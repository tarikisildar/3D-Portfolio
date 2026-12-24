import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import projects from '@/data/projects'
import { ProjectDetail } from '@/components/ui/ProjectDetail'
import { hasShareCard } from '@/components/ui/imageSizes'
import { summaryOf } from '@/components/ui/projectList'
import { pageMetadata } from '@/app/metadata'

type Props = {
  params: Promise<{ slug: string }>
}

const find = async (params: Props['params']) => {
  const { slug } = await params
  return projects.find((p) => p.slug === slug)
}

export function generateStaticParams() {
  return projects.map(({ slug }) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await find(params)
  if (!project) return {}
  return pageMetadata({
    title: project.title,
    description: summaryOf(project),
    path: `/projects/${project.slug}`,
    image: hasShareCard(project.imageUrl) ? `/images/og/${project.slug}.jpg` : project.imageUrl,
  })
}

export default async function ProjectPage({ params }: Props) {
  const project = await find(params)
  if (!project) notFound()
  return <ProjectDetail project={project} />
}
