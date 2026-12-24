/*
 * Takes the grain out of a baked light, along the surfaces of the room.
 *
 * An image denoiser works on the atlas, where a radiator is a row of strips a
 * few texels wide and next to each other lie things from opposite ends of the
 * flat. It takes the grain on such strips for detail, which showed as blotches
 * as soon as the brightest lamp was off. Here every texel is averaged with
 * those that are close in the room, face the same way and lie in the same
 * plane, whichever piece of the atlas they are on.
 *
 *   cc -O3 -ffast-math -o clean clean.c -lpthread
 *   clean <size> pos.f32 nor.f32 a.f32 b.f32 out.f32
 *
 * All files are size x size RGBA floats. a and b are two halves of the same
 * bake with different seeds: how far they differ says how noisy a texel is.
 */
#include <math.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { float x, y, z; } V;
/* c is the mean of the halves a and b, which are cleaned side by side: how far
   they still differ is how much grain is really left. */
typedef struct { V p, n, c, a, b; float var; int at; } T;

static T *t;
typedef struct { V a, b; } Pair;
static Pair *next_;
static int count, *start;
static int nx, ny, nz;
static V lo;
static float cell, reach, sharp, tol;
static int threads = 8;

static float *load(const char *path, size_t n) {
  float *d = malloc(n * 4);
  FILE *f = fopen(path, "rb");
  if (!f || fread(d, 4, n, f) != n) { fprintf(stderr, "cannot read %s\n", path); exit(1); }
  fclose(f);
  /* A bake has the odd texel that is no number; one would spoil all around it.
     By its bits, since -ffast-math takes every float for a number. */
  int bad = 0;
  for (size_t i = 0; i < n; i++) {
    unsigned bits;
    memcpy(&bits, d + i, 4);
    if ((bits & 0x7f800000u) == 0x7f800000u) { d[i] = 0; d[i | 3] = 0; bad++; }
  }
  if (bad) printf("clean: %d bad values in %s\n", bad, path);
  return d;
}
static inline V sub(V a, V b) { return (V){a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float lum(V c) { return 0.2126f * c.x + 0.7152f * c.y + 0.0722f * c.z; }
static inline int clampi(int v, int n) { return v < 0 ? 0 : v >= n ? n - 1 : v; }

/* Sort the texels into boxes of `size` metres. */
static void sort_(float size) {
  cell = size;
  V hi = lo = t[0].p;
  for (int i = 0; i < count; i++) {
    V p = t[i].p;
    lo.x = fminf(lo.x, p.x); lo.y = fminf(lo.y, p.y); lo.z = fminf(lo.z, p.z);
    hi.x = fmaxf(hi.x, p.x); hi.y = fmaxf(hi.y, p.y); hi.z = fmaxf(hi.z, p.z);
  }
  nx = (hi.x - lo.x) / cell + 1; ny = (hi.y - lo.y) / cell + 1; nz = (hi.z - lo.z) / cell + 1;
  size_t cells = (size_t)nx * ny * nz;
  free(start);
  start = calloc(cells + 1, sizeof(int));
  int *key = malloc(count * sizeof(int));
  for (int i = 0; i < count; i++) {
    V d = sub(t[i].p, lo);
    key[i] = clampi(d.x / cell, nx) + nx * (clampi(d.y / cell, ny) + ny * clampi(d.z / cell, nz));
    start[key[i] + 1]++;
  }
  for (size_t c = 0; c < cells; c++) start[c + 1] += start[c];
  int *fill = malloc(cells * sizeof(int));
  memcpy(fill, start, cells * sizeof(int));
  T *s = malloc(count * sizeof(T));
  for (int i = 0; i < count; i++) s[fill[key[i]]++] = t[i];
  free(t); free(key); free(fill);
  t = s;
}

static float *nextVar, *around;
static void *pass(void *arg) {
  long id = (long)arg;
  float rr = reach * reach, k = 4.5f / rr;
  for (int i = id; i < count; i += threads) {
    T *a = &t[i];
    /* Starting with itself, which the sampling below might pass over. */
    float la = lum(a->c), w0 = 1;
    V sa = a->a, sb = a->b, d0 = sub(a->p, lo);
    int cx = clampi(d0.x / cell, nx), cy = clampi(d0.y / cell, ny), cz = clampi(d0.z / cell, nz);
    for (int z = cz ? cz - 1 : 0; z <= cz + 1 && z < nz; z++)
      for (int y = cy ? cy - 1 : 0; y <= cy + 1 && y < ny; y++)
        for (int x = cx ? cx - 1 : 0; x <= cx + 1 && x < nx; x++) {
          int c = x + nx * (y + ny * z);
          int from = start[c], to = start[c + 1];
          /* Crowded boxes are sampled, which is plenty for an average. */
          int step = 1 + (to - from) / 160;
          for (int j = from + (step > 1 ? i % step : 0); j < to; j += step) {
            if (j == i) continue;
            T *b = &t[j];
            float n = dot(a->n, b->n);
            if (n < 0.75f) continue;
            V d = sub(b->p, a->p);
            float r = dot(d, d);
            if (r > rr) continue;
            float off = dot(a->n, d) / 0.006f;
            float dl = lum(b->c) - la;
            /* Differences the grain explains are no edge. */
            float noise = a->var + b->var;
            float apart = dl * dl / (sharp * noise + tol * tol * (la * la) + 1e-12f);
            float w = expf(-r * k - off * off - (1 - n) * 24.0f - apart);
            sa.x += w * b->a.x; sa.y += w * b->a.y; sa.z += w * b->a.z;
            sb.x += w * b->b.x; sb.y += w * b->b.y; sb.z += w * b->b.z;
            w0 += w;
          }
        }
    next_[i] = (Pair){{sa.x / w0, sa.y / w0, sa.z / w0}, {sb.x / w0, sb.y / w0, sb.z / w0}};
  }
  return NULL;
}
static void *spread(void *arg) {   /* how noisy it is around here */
  long id = (long)arg;
  float rr = reach * reach;
  for (int i = id; i < count; i += threads) {
    T *a = &t[i];
    float s = 0, w = 0, m = 0;
    V d0 = sub(a->p, lo);
    int cx = clampi(d0.x / cell, nx), cy = clampi(d0.y / cell, ny), cz = clampi(d0.z / cell, nz);
    for (int z = cz ? cz - 1 : 0; z <= cz + 1 && z < nz; z++)
      for (int y = cy ? cy - 1 : 0; y <= cy + 1 && y < ny; y++)
        for (int x = cx ? cx - 1 : 0; x <= cx + 1 && x < nx; x++) {
          int c = x + nx * (y + ny * z);
          int step = 1 + (start[c + 1] - start[c]) / 80;
          for (int j = start[c]; j < start[c + 1]; j += step) {
            V d = sub(t[j].p, a->p);
            if (dot(d, d) > rr || dot(a->n, t[j].n) < 0.75f) continue;
            s += t[j].var; m += lum(t[j].c); w++;
          }
        }
    nextVar[i] = w ? s / w : a->var;
    around[i] = w ? m / w : lum(a->c);
  }
  return NULL;
}
static void all(void *(*f)(void *)) {
  pthread_t th[64];
  for (long i = 0; i < threads; i++) pthread_create(&th[i], NULL, f, (void *)i);
  for (int i = 0; i < threads; i++) pthread_join(th[i], NULL);
}

static void scale_(V *v, float q) { v->x *= q; v->y *= q; v->z *= q; }
static void join_(T *e) {
  e->c = (V){(e->a.x + e->b.x) / 2, (e->a.y + e->b.y) / 2, (e->a.z + e->b.z) / 2};
  float d = lum(e->a) - lum(e->b);
  e->var = d * d / 4;
}

int main(int argc, char **argv) {
  if (argc != 7) { fprintf(stderr, "usage: clean size pos nor a b out\n"); return 1; }
  int size = atoi(argv[1]);
  size_t n = (size_t)size * size;
  float *pos = load(argv[2], n * 4), *nor = load(argv[3], n * 4);
  float *a = load(argv[4], n * 4), *b = load(argv[5], n * 4);
  t = malloc(n * sizeof(T));
  for (size_t i = 0; i < n; i++) {
    if (a[i * 4 + 3] < 0.5f || b[i * 4 + 3] < 0.5f || pos[i * 4 + 3] < 0.5f) continue;
    V p = {pos[i * 4], pos[i * 4 + 1], pos[i * 4 + 2]};
    V m = {nor[i * 4] * 2 - 1, nor[i * 4 + 1] * 2 - 1, nor[i * 4 + 2] * 2 - 1};
    float l = sqrtf(dot(m, m));
    if (l < 0.5f) continue;
    V ca = {a[i * 4], a[i * 4 + 1], a[i * 4 + 2]}, cb = {b[i * 4], b[i * 4 + 1], b[i * 4 + 2]};
    t[count++] = (T){p, {m.x / l, m.y / l, m.z / l}, {0, 0, 0}, ca, cb, 0, (int)i};
  }
  next_ = malloc(count * sizeof(Pair));
  nextVar = malloc(count * sizeof(float));
  around = malloc(count * sizeof(float));
  /* Close by first; then wider, trusting the cleaner colours to show edges. The
     last passes are for walls in the light of a dim lamp, where what is left
     drifts over them like clouds. */
  const float R[] = {0.025f, 0.05f, 0.10f, 0.20f, 0.40f, 0.80f}, S[] = {10.0f, 10.0f, 10.0f, 10.0f, 10.0f, 10.0f},
              TOL[] = {0.10f, 0.05f, 0.04f, 0.03f, 0.02f, 0.02f};
  const int passes = sizeof R / sizeof *R;
  for (int k = 0; k < passes; k++) {
    /* What grain is left is measured over about twice the last reach. */
    sort_(reach = k ? 2 * R[k - 1] : 0.03f);
    for (int i = 0; i < count; i++) join_(&t[i]);
    all(spread);
    for (int i = 0; i < count; i++) {
      t[i].var = nextVar[i];
      if (k > 1) continue;
      /* Single stray sparks, far above what the grain around them explains. */
      float l = lum(t[i].c), most = around[i] + 2.5f * sqrtf(nextVar[i]);
      if (l > most) { float q = most / l; scale_(&t[i].a, q); scale_(&t[i].b, q); join_(&t[i]); }
    }
    sort_(reach = R[k]);
    sharp = S[k]; tol = TOL[k];
    all(pass);
    for (int i = 0; i < count; i++) { t[i].a = next_[i].a; t[i].b = next_[i].b; }
  }
  for (int i = 0; i < count; i++) join_(&t[i]);
  for (size_t i = 0; i < n; i++) { a[i * 4] = (a[i * 4] + b[i * 4]) / 2; a[i * 4 + 1] = (a[i * 4 + 1] + b[i * 4 + 1]) / 2; a[i * 4 + 2] = (a[i * 4 + 2] + b[i * 4 + 2]) / 2; }
  for (int i = 0; i < count; i++) { float *o = a + (size_t)t[i].at * 4; o[0] = t[i].c.x; o[1] = t[i].c.y; o[2] = t[i].c.z; }
  FILE *f = fopen(argv[6], "wb");
  fwrite(a, 4, n * 4, f);
  fclose(f);
  printf("clean: %d texels\n", count);
  return 0;
}
