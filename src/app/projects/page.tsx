import { Suspense } from 'react'
import { ProjectsIndex, ProjectsList } from './ProjectsIndex'
import { pageMetadata } from '@/app/metadata'

const LEDE = 'Graphics, robotics and the occasional game. Open one to read how it was made.'

export const metadata = pageMetadata({ title: 'Projects', description: LEDE, path: '/projects' })

export default function Projects() {
  return (
    // The filters live in the URL, which is only known in the browser. Until
    // then, and for anything that doesn't run scripts, the full list stands.
    <Suspense fallback={<ProjectsList lede={LEDE} />}>
      <ProjectsIndex lede={LEDE} />
    </Suspense>
  )
}
