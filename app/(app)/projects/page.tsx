"use client";

import { ProjectsBoard } from "@/components/projects-board";
import { PageHeader } from "@/components/ui";

export default function ProjectsPage() {
  return (
    <>
      <PageHeader
        title="Projects"
        description="Organize main projects, subprojects, and who can be assigned tasks on each."
      />
      <ProjectsBoard />
    </>
  );
}
