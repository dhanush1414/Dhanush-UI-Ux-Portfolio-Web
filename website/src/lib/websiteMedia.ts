
import { supabase } from "./supabase";
import { getWebsiteContent } from "./websiteContent";

export function publicWebsiteMedia(
  value: unknown,
  bucket: string
) {

  if (typeof value !== "string" || !value) {
    return "";
  }

  try {

    const url = new URL(value);

    const origin = new URL(
      import.meta.env.PUBLIC_SUPABASE_URL
    ).origin;

    const prefix =
      `/storage/v1/object/public/${bucket}/published/website/`;

    if (
      url.protocol !== "https:" ||
      url.origin !== origin ||
      !url.pathname.startsWith(prefix) ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) {
      return "";
    }

    return url.href;

  } catch {
    return "";
  }

}

export async function connectPortrait(
  selector: string
) {

  const image =
    document.querySelector<HTMLImageElement>(
      selector
    );

  if (!image) return;

  try {

    const result = await getWebsiteContent();

    let url = "";

    if (result.mode === "draft") {

      const profile = result.content.profile?.find(
        row => row.item_key === "main-draft"
      )?.content;

      const path = profile?.portrait_path;

      if (
        typeof path === "string" &&
        /^media\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|avif|gif)$/i
          .test(path)
      ) {

        const { data, error } =
          await supabase.storage
            .from("portfolio-drafts")
            .createSignedUrl(path, 900);

        if (error) throw error;

        url = data.signedUrl;

      }

    } else {

      url = publicWebsiteMedia(
        result.media.portrait_url,
        "portfolio-media"
      );

    }

    if (!url || !image.isConnected) return;

    // Confirm the replacement image loads first.

    const replacement = new Image();

    replacement.referrerPolicy = "no-referrer";

    replacement.onload = () => {

      if (!image.isConnected) return;

      image.removeAttribute("srcset");
      image.referrerPolicy = "no-referrer";
      image.src = url;

    };

    replacement.src = url;

  } catch (error) {

    console.warn("Portrait CMS unavailable", error);

  }

}
