import { supabase } from "./supabase";

type ContentItem = {
  item_key: string;
  title: string;
  sort_order: number;
  content: Record<string, unknown>;
};

type WebsiteContent = Record<string, ContentItem[]>;

const sections = [
  "profile",
  "experience",
  "education",
  "skills",
  "tools",
  "services",
  "resume",
  "settings"
];

async function loadWebsiteContent() {
  const params = new URLSearchParams(
    window.location.search
  );

  const isPreview =
    params.get("cms-preview") === "draft";

  if (isPreview) {
    const { data: auth, error: authError } =
      await supabase.auth.getUser();

    if (
      authError ||
      auth.user?.id !==
      "63953d11-3756-4d38-b113-9b2f8b7db085"
    ) {
      throw new Error("Admin login required for preview.");
    }

    const { data, error } = await supabase
      .from("cms_content")
      .select("section,item_key,title,sort_order,content")
      .eq("status", "draft")
      .in("section", sections)
      .order("sort_order");

    if (error) throw error;

    const content: WebsiteContent = {};

    for (const item of data || []) {
      content[item.section] ??= [];
      content[item.section].push(item);
    }

    return {
      mode: "draft" as const,
      content,
      media: {} as Record<string, unknown>,
    version: null
    };
  }

  const { data, error } = await supabase
    .from("cms_public_snapshot")
    .select("payload,version")
    .eq("id", "website")
    .maybeSingle();

  if (error) throw error;

  return {
    mode: "published" as const,
    content: (
      data?.payload?.content || {}
    ) as WebsiteContent,
    media: (data?.payload?.media || {}) as Record<string, unknown>,
    version: data?.payload?.content
      ? data.version
      : null
  };
}


type ContentRequest =
  ReturnType<typeof loadWebsiteContent>;

const pendingContentRequests =
  new Map<string, ContentRequest>();

export function getWebsiteContent(): ContentRequest {

  const draft = new URLSearchParams(
    window.location.search
  ).get("cms-preview") === "draft";

  const key = draft ? "draft" : "published";

  const existing =
    pendingContentRequests.get(key);

  if (existing) return existing;

  const request = loadWebsiteContent()
    .finally(() => {

      pendingContentRequests.delete(key);

    });

  pendingContentRequests.set(key, request);

  return request;

}
