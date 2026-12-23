'use client'

import { useChapter } from '@/components/three/ChapterContext'
import { professional } from '@/data/links'

/**
 * The sheet's title block, where a drawing is signed: whose this is, where
 * they are, how to reach them, and credit for the models the rooms are built
 * from. Not a second navigation; the rail along the bottom is that.
 */

const MODEL_CREDITS = [
  'Boombox by Poly by Google [CC-BY] via Poly Pizza',
  'Blackboard by Poly by Google [CC-BY] via Poly Pizza',
  'Air Fryer by Zsky [CC-BY] via Poly Pizza',
  'Coffee Machine by J-Toastie [CC-BY] via Poly Pizza',
  'Furniture Set by Kenney',
  'Graphics card by pgonarg [CC-BY] via Poly Pizza',
  'Gaming Computer by Alex Safayan [CC-BY] via Poly Pizza',
  'Radiator by Poly by Google [CC-BY] via Poly Pizza',
  'Round Table by CMHT Oculus [CC-BY] via Poly Pizza',
]

export default function Footer() {
  const { chapter } = useChapter()
  const [from, to] = chapter.period

  return (
    <footer className="screen-only mx-auto max-w-6xl px-6 pb-12 pt-6">
      <div className="quiet-links grid border border-[var(--ink)] bg-[var(--plaster-lift)] text-[0.9375rem] md:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="flex flex-col justify-between gap-6 px-4 py-3.5 max-md:border-b md:border-r border-[var(--rule-soft)]">
          <p className="u-name text-[1.375rem]">Tarik Isildar</p>
          <p className="text-[0.875rem] text-[var(--ink-soft)]">
            {chapter.city}, <span className="u-figures">{from}&ndash;{to ?? 'now'}</span>
          </p>
        </div>

        <ul className="px-4 py-2 max-md:border-b md:border-r border-[var(--rule-soft)]">
          {professional.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                {...(link.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="u-link inline-block py-1.5"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="px-4 py-3.5 text-[0.875rem] text-[var(--ink-soft)]">
          <p>Rooms modelled in Blender, rendered with Three.js.</p>
          <details className="mt-1">
            <summary className="w-fit cursor-pointer py-1.5 hover:text-[var(--ink)]">3D model credits</summary>
            <ul className="mb-2 mt-1 space-y-1">
              {MODEL_CREDITS.map((credit) => (
                <li key={credit}>{credit}</li>
              ))}
            </ul>
          </details>
          <p className="mt-1">&copy; {new Date().getFullYear()} Tarik Isildar</p>
        </div>
      </div>
    </footer>
  )
}
