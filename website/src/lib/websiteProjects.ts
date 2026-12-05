
import { supabase } from "./supabase";
import { getWebsiteContent } from "./websiteContent";
import demoProjects from "../Data/Projects.json";

type Asset = {
  type: "image" | "pdf";
  src: string;
  alt?: string;
};

export type WebsiteProject = {
  id: string;
  slug: string;
  name: string;
  title: string;
  category: string;
  author: string;
  date: string;
  thumbnail: string;
  featured: boolean;
  published: boolean;
  demo: boolean;
  showcase: {
    mode: string;
    allowDownload: boolean;
    assets: Asset[];
  };
};

function text(value: unknown) {
  return typeof value === "string"
    ? value.trim()
    : "";
}

function safePublicAsset(value: unknown) {

  const src = text(value);

  if (!src) return "";

  try {

    const url = new URL(
      src,
      window.location.origin
    );

    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) return "";

    if (
      url.origin === window.location.origin &&
      (
        url.pathname.startsWith("/Images/") ||
        url.pathname.startsWith("/Projects/")
      )
    ) {
      return url.href;
    }

    const storageOrigin = new URL(
      import.meta.env.PUBLIC_SUPABASE_URL
    ).origin;

    if (
      url.protocol === "https:" &&
      url.origin === storageOrigin &&
      (
        url.pathname.startsWith(
          "/storage/v1/object/public/portfolio-media/"
        ) ||
        url.pathname.startsWith(
          "/storage/v1/object/public/portfolio-documents/"
        )
      )
    ) {
      return url.href;
    }

  } catch {
    return "";
  }

  return "";

}

async function signDraft(path: string) {

  if (!path) return "";

  const { data, error } = await supabase
    .storage
    .from("portfolio-drafts")
    .createSignedUrl(path, 900);

  if (error) {
    console.warn("Draft asset unavailable.");
    return "";
  }

  return data?.signedUrl || "";

}

async function normalizeProject(
  row: Record<string, any>,
  draft: boolean
): Promise<WebsiteProject | null> {

  const slug = text(row.slug);

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return null;
  }

  const title = text(row.title);

  if (!title) return null;

  let thumbnail = safePublicAsset(row.thumbnail);

  if (draft && text(row.thumbnail_draft_path)) {

    thumbnail =
      await signDraft(row.thumbnail_draft_path) ||
      thumbnail;

  }

  const assets: Asset[] = [];

  const items = Array.isArray(row.showcase?.assets)
    ? row.showcase.assets
    : [];

  for (const item of items) {

    if (
      !item ||
      !["image", "pdf"].includes(item.type)
    ) continue;

    let src = safePublicAsset(item.src);

    if (
      draft &&
      item.bucket === "portfolio-drafts" &&
      text(item.path)
    ) {
      src = await signDraft(item.path);
    }

    if (!src) continue;

    assets.push({
      type: item.type,
      src,
      alt: text(item.alt) || title
    });

  }

  return {
    id: String(row.id),
    slug,
    title,
    name: text(row.name) || title,
    category: text(row.category),
    author: text(row.author),
    date: text(row.display_date) || text(row.date),
    thumbnail,
    featured: row.featured === true,
    published: row.status === "published" ||
      row.published === true,
    demo: row.demo === true,

    showcase: {
      mode: row.showcase?.mode === "pages"
        ? "pages"
        : "continuous",

      allowDownload:
        row.showcase?.allowDownload === true,

      assets
    }
  };

}

export function projectHref(
  slug: string,
  draft = false
) {

  const params = new URLSearchParams();

  if (draft) {
    params.set("cms-preview", "draft");
  }

  params.set("project", slug);

  return "/projects/?" + params.toString();

}

async function loadProjects() {

  const draft = new URLSearchParams(
    window.location.search
  ).get("cms-preview") === "draft";

  let rows: Record<string, any>[] = [];
  let source: "demo" | "cms" = "cms";

  if (draft) {

    // Verify authenticated admin first.
    await getWebsiteContent();

    const { data, error } = await supabase
      .from("cms_projects")
      .select(
        "id,slug,name,title,category,author," +
        "display_date,thumbnail,thumbnail_draft_path," +
        "featured,demo,status,showcase,sort_order"
      )
      .in("status", ["draft", "published"])
      .order("sort_order")
      .order("slug");

    if (error) throw error;

    rows = data || [];

  } else {

    const { data, error } = await supabase
      .from("cms_public_snapshot")
      .select("payload")
      .eq("id", "website")
      .maybeSingle();

    if (error) throw error;

    const published = data?.payload?.projects;

    if (Array.isArray(published)) {

      rows = published;

    } else {

      // Preserve existing demo projects
      // until first project publication.
      source = "demo";

      rows = demoProjects.filter(
        project => project.published
      );

    }

  }

  const normalized = await Promise.all(
    rows.map(row => normalizeProject(row, draft))
  );

  const projects = normalized.filter(
    (project): project is WebsiteProject =>
      project !== null
  );

  return {
    mode: draft
      ? "draft" as const
      : "published" as const,
    source,
    projects
  };

}

let cached: ReturnType<typeof loadProjects> | undefined;

export function getWebsiteProjects() {

  cached ??= loadProjects();

  return cached;

}
