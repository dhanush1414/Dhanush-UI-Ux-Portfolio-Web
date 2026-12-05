import { supabase } from "./supabase";

export async function publishWebsite() {

  const { data: auth, error: authError } =
    await supabase.auth.getUser();

  if (
    authError ||
    auth.user?.id !==
    "63953d11-3756-4d38-b113-9b2f8b7db085"
  ) {
    throw new Error("Admin login required.");
  }

  const { data, error } = await supabase
    .from("cms_content")
    .select("section,content")
    .eq("item_key", "main-draft")
    .eq("status", "draft")
    .in("section", ["profile", "resume"]);

  if (error) throw error;

  const profile = data?.find(
    row => row.section === "profile"
  )?.content || {};

  const resume = data?.find(
    row => row.section === "resume"
  )?.content || {};

  const release = crypto.randomUUID();
  const prefix = `published/website/${release}`;

  const transfers: {
    path: string;
    bucket: string;
    destination: string;
  }[] = [];

  function prepare(
    value: unknown,
    slot: string,
    kind: "image" | "document" | "pdf"
  ) {

    const path = typeof value === "string"
      ? value.trim()
      : "";

    if (!path) return;

    if (
      !/^media\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/
        .test(path)
    ) {
      throw new Error("Invalid media path: " + slot);
    }

    const ext =
      path.split(".").pop()!.toLowerCase();

    const allowed = kind === "image"
      ? ["jpg", "jpeg", "png", "webp", "avif", "gif"]
      : kind === "pdf"
        ? ["pdf"]
        : ["pdf", "doc", "docx"];

    if (!allowed.includes(ext)) {
      throw new Error("Invalid file type: " + slot);
    }

    transfers.push({
      path,
      bucket: kind === "image"
        ? "portfolio-media"
        : "portfolio-documents",
      destination: `${prefix}/${slot}.${ext}`
    });

  }

  prepare(
    profile.portrait_path,
    "portrait",
    "image"
  );

  prepare(
    resume.original_path,
    "resume-original",
    "document"
  );

  const original = String(
    resume.original_path || ""
  ).trim();

  const preview = String(
    resume.preview_path || ""
  ).trim();

  const originalIsPdf =
    original.toLowerCase().endsWith(".pdf");

  const originalIsWord =
    /\.docx?$/i.test(original);

  if (originalIsWord && !preview) {
    throw new Error(
      "Upload a separate PDF preview for the Word resume."
    );
  }

  if (
    preview &&
    !(originalIsPdf && preview === original)
  ) {
    prepare(
      preview,
      "resume-preview",
      "pdf"
    );
  }

  if (transfers.length && !window.confirm(
    "The selected profile and resume files will become publicly accessible. Continue?"
  )) {
    throw new Error("Publishing cancelled.");
  }

  for (const file of transfers) {

    const { error: copyError } =
      await supabase.storage
        .from("portfolio-drafts")
        .copy(
          file.path,
          file.destination,
          {
            destinationBucket: file.bucket
          }
        );

    if (copyError) throw copyError;

  }

  return await supabase.rpc(
    "cms_publish_website",
    {
      p_release: release,
      p_expected_profile: profile,
      p_expected_resume: resume
    }
  );

}
