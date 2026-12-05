
import { getWebsiteContent } from "./websiteContent";

const clean = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

function linkedinURL(value: string) {

  try {

    const url = new URL(
      value.startsWith("https://")
        ? value
        : "https://" + value
    );

    if (
      url.protocol === "https:" &&
      (
        url.hostname === "linkedin.com" ||
        url.hostname === "www.linkedin.com"
      ) &&
      !url.username &&
      !url.password
    ) {
      return url.href;
    }

  } catch {}

  return "";

}

function preservePreviewNavigation() {

  if (
    new URLSearchParams(location.search)
      .get("cms-preview") !== "draft"
  ) return;

  document.querySelectorAll<HTMLAnchorElement>(
    "a[href]"
  ).forEach(link => {

    if (
      link.hasAttribute("download") ||
      /exit preview/i.test(link.textContent || "")
    ) return;

    const href = link.getAttribute("href") || "";

    if (href.startsWith("#")) return;

    try {

      const url = new URL(href, location.origin);

      if (url.origin !== location.origin) return;

      const valid =
        /^\/(about|resume|projects|contact)?\/?$/
          .test(url.pathname) ||
        /^\/projects\/[a-z0-9-]+\/?$/
          .test(url.pathname);

      if (!valid) return;

      url.searchParams.set("cms-preview", "draft");

      link.href = url.pathname +
        url.search + url.hash;

    } catch {}

  });

}

export async function applyGlobalCMS() {

  const footer = document.querySelector<HTMLElement>(
    ".site-footer"
  );

  if (!footer || footer.dataset.globalCmsReady) return;

  footer.dataset.globalCmsReady = "true";

  preservePreviewNavigation();

  try {

    const result = await getWebsiteContent();

    if (!footer.isConnected) return;

    const settings = result.content.settings?.find(
      item => item.item_key === "main-draft"
    )?.content || {};

    const profile = result.content.profile?.find(
      item => item.item_key === "main-draft"
    )?.content || {};

    const email = clean(profile.email);
    const phone = clean(profile.phone);
    const linkedin = linkedinURL(clean(profile.linkedin));
    const locationName = clean(profile.location);

    const emailValid =
      /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/
        .test(email);

    const phoneNumber =
      phone.replace(/[^\d+]/g, "");

    const phoneValid =
      /^\+?\d{7,15}$/.test(phoneNumber);

    // Update direct email links.

    if (emailValid) {

      document.querySelectorAll<HTMLAnchorElement>(
        'a[href^="mailto:"]'
      ).forEach(link => {

        if (link.href.includes("?")) return;

        link.href = "mailto:" + email;

        if (link.closest(".footer-contact")) {
          link.textContent = email;
        }

      });

      document.querySelectorAll<HTMLElement>(
        "[data-copy-email]"
      ).forEach(button => {
        button.dataset.copyEmail = email;
      });

    }

    // Update telephone links.

    if (phoneValid) {

      document.querySelectorAll<HTMLAnchorElement>(
        'a[href^="tel:"]'
      ).forEach(link => {

        link.href = "tel:" + phoneNumber;

        if (link.closest(".footer-contact")) {
          link.textContent = phone;
        }

      });

    }

    // Update footer LinkedIn link.

    if (linkedin) {

      footer.querySelectorAll<HTMLAnchorElement>(
        ".footer-contact a"
      ).forEach(link => {

        if (
          linkedinURL(link.href)
        ) {

          link.href = linkedin;

          link.textContent =
            linkedin.replace(/^https:\/\//, "");

        }

      });

    }

    // Update existing Contact page information cards.

    document.querySelectorAll(".contact-card")
      .forEach(card => {

        const label =
          card.querySelector(".detail-label")
            ?.textContent?.trim();

        const value =
          card.querySelector<HTMLElement>(
            ".detail-value"
          );

        if (!value) return;

        let display = "";
        let href = "";

        if (label === "Email" && emailValid) {

          display = email;
          href = "mailto:" + email;

        } else if (
          label === "Phone" && phoneValid
        ) {

          display = phone;
          href = "tel:" + phoneNumber;

        } else if (
          label === "LinkedIn" && linkedin
        ) {

          display =
            linkedin.replace(/^https:\/\//, "");

          href = linkedin;

        } else if (label === "Location") {

          display = locationName;

        }

        if (!display) return;

        value.textContent = display;

        if (
          value instanceof HTMLAnchorElement &&
          href
        ) {
          value.href = href;
        }

        const action =
          card.querySelector<HTMLAnchorElement>(
            "a.contact-action"
          );

        if (action && href) {
          action.href = href;
        }

      });

    // Footer copyright.

    const copyright =
      clean(settings.copyright);

    const copyrightElement =
      footer.querySelector(".footer-bottom p");

    if (copyright && copyrightElement) {
      copyrightElement.textContent = copyright;
    }

    // Hide explicit Hire me CTAs when unavailable.
    // Keep normal Contact links available.

    if (settings.available_for_work === false) {

      document.querySelectorAll<HTMLElement>(
        "a, button"
      ).forEach(element => {

        const label = element.textContent
          ?.replace(/\s+/g, " ")
          .trim()
          .toLowerCase();

        if (label === "hire me") {

          element.hidden = true;
          element.style.display = "none";

        }

      });

    }

    // Home page metadata.
    // Build-time SEO integration remains separate.

    if (location.pathname === "/") {

      const title =
        clean(settings.meta_title) ||
        clean(settings.site_name);

      if (title) document.title = title;

      const description =
        clean(settings.meta_description);

      const meta = document.querySelector(
        'meta[name="description"]'
      );

      if (description && meta) {
        meta.setAttribute("content", description);
      }

    }

  } catch (error) {

    console.warn("Global CMS unavailable", error);

  }

}
