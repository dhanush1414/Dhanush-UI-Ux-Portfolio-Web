import { supabase } from "./supabase";

const ADMIN =
  "63953d11-3756-4d38-b113-9b2f8b7db085";

async function verifyAdmin() {

  const { data, error } =
    await supabase.auth.getUser();

  if (error || data.user?.id !== ADMIN) {
    throw new Error("Admin login required.");
  }

}

export async function getLiveProjectIds() {

  const { data, error } = await supabase
    .from("cms_public_snapshot")
    .select("payload")
    .eq("id", "website")
    .maybeSingle();

  if (error) throw error;

  const projects = data?.payload?.projects;

  return new Set<string>(
    Array.isArray(projects)
      ? projects.map((p: any) => String(p.id))
      : []
  );

}

export function getProjectStatus(
  project: { id: string; status: string },
  liveIds: ReadonlySet<string>
) {
  if (liveIds.has(project.id)) return "published";

  return project.status === "archived" ? "archived" : "draft";
}

export async function publishProject(
  projectId: string,
  progress: (message: string) => void
) {

  await verifyAdmin();

  const { data: project, error } = await supabase
    .from("cms_projects")
    .select("*")
    .eq("id", projectId)
    .single();

  if (error) throw error;

  if (project.status === "archived") {
    throw new Error("Restore the archived project first.");
  }

  if (!project.name?.trim() || !project.title?.trim()) {
    throw new Error("Project name and title are required.");
  }

  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug)
  ) {
    throw new Error("Invalid project slug.");
  }

  const assets = project.showcase?.assets;

  if (!Array.isArray(assets) || !assets.length) {
    throw new Error("Add case study artwork before publishing.");
  }

  const release = crypto.randomUUID();

  const prefix =
    `published/projects/${project.id}/${release}`;

  const transfers: {
    source: string;
    bucket: string;
    destination: string;
  }[] = [];

  function prepare(
    type: string,
    source: string,
    privatePath: string,
    slot: string
  ) {

    if (!["image", "pdf"].includes(type)) {
      throw new Error("Unsupported asset type.");
    }

    const path = privatePath || source || "";

    const extension =
      path.split(".").pop()?.toLowerCase() || "";

    const valid = type === "pdf"
      ? extension === "pdf"
      : [
          "jpg", "jpeg", "png",
          "webp", "avif", "gif"
        ].includes(extension);

    if (!valid) {
      throw new Error(`Invalid file: ${slot}`);
    }

    if (privatePath) {

      if (
        !/^(media|case-studies)\/[a-zA-Z0-9_./-]+$/
          .test(privatePath) ||
        privatePath.includes("..")
      ) {
        throw new Error("Invalid private file path.");
      }

      transfers.push({

        source: privatePath,

        bucket: type === "pdf"
          ? "portfolio-documents"
          : "portfolio-media",

        destination:
          `${prefix}/${slot}.${extension}`

      });

    } else {

      const local = path.replace(/%20/g, " ");

      if (
        !/^\/(Images|Projects)\/[a-zA-Z0-9_./ -]+$/
          .test(local) ||
        local.includes("..")
      ) {
        throw new Error(
          "Use an uploaded file or a local website asset."
        );
      }

    }

  }

  prepare(
    "image",
    project.thumbnail,
    project.thumbnail_draft_path,
    "thumbnail"
  );

  assets.forEach((asset: any, index: number) => {

    if (!asset) {
      throw new Error("Invalid case study asset.");
    }

    if (
      asset.bucket &&
      asset.bucket !== "portfolio-drafts"
    ) {
      throw new Error("Unsupported source bucket.");
    }

    if (
      asset.bucket === "portfolio-drafts" &&
      !asset.path
    ) {
      throw new Error("Missing private asset path.");
    }

    prepare(
      asset.type,
      asset.src,
      asset.bucket === "portfolio-drafts"
        ? asset.path
        : "",
      `asset-${index + 1}`
    );

  });

  for (const [index, file] of transfers.entries()) {

    progress(
      `Publishing file ${index + 1} of ${transfers.length}...`
    );

    const { error: copyError } =
      await supabase.storage
        .from("portfolio-drafts")
        .copy(
          file.source,
          file.destination,
          {
            destinationBucket: file.bucket
          }
        );

    if (copyError) throw copyError;

  }

  progress("Updating live project snapshot...");

  const { data, error: publishError } =
    await supabase.rpc("cms_publish_project", {
      p_project_id: project.id,
      p_release: release,
      p_expected: project
    });

  if (publishError) throw publishError;

  if (!data?.success) {
    throw new Error("Publish result was not confirmed.");
  }

  return data;

}

export async function unpublishProject(
  projectId: string
) {

  await verifyAdmin();

  const { data, error } = await supabase.rpc(
    "cms_unpublish_project",
    {
      p_project_id: projectId
    }
  );

  if (error) throw error;

  if (!data?.success) {
    throw new Error("Unpublish was not confirmed.");
  }

  return data;

}
