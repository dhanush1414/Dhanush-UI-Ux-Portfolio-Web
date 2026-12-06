
import { getWebsiteContent } from "./websiteContent";

type Source = "contact" | "home" | "footer";

type Turnstile = {
  render: (
    element: HTMLElement,
    options: Record<string, unknown>
  ) => string;
  remove: (id: string) => void;
};

function turnstileAPI() {
  return (
    window as Window & {
      turnstile?: Turnstile
    }
  ).turnstile;
}

let scriptPromise: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {

  const existing = turnstileAPI();

  if (existing) return Promise.resolve(existing);

  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<Turnstile>(
    (resolve, reject) => {

      const script = document.createElement("script");

      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

      script.async = true;

      const timer = window.setTimeout(() => {

        script.remove();
        reject(new Error("Security verification failed to load."));

      }, 15000);

      script.onload = () => {

        window.clearTimeout(timer);

        const api = turnstileAPI();

        if (api) {
          resolve(api);
        } else {
          script.remove();
          reject(new Error("Security verification unavailable."));
        }

      };

      script.onerror = () => {

        window.clearTimeout(timer);
        script.remove();

        reject(new Error("Unable to load security verification."));

      };

      document.head.append(script);

    }
  ).catch(error => {

    scriptPromise = undefined;
    throw error;

  });

  return scriptPromise;

}

async function verify(container: HTMLElement) {

  // Accept a raw site key or an assignment copied from an environment file.
  const sitekey = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY
    ?.trim()
    .replace(/^PUBLIC_TURNSTILE_SITE_KEY\s*=\s*/, "");

  if (!sitekey) {
    throw new Error("Security verification is unavailable. Please try again later.");
  }

  const api = await loadTurnstile();

  let widgetId: string | undefined;
  let timer: number | undefined;

  try {

    return await new Promise<string>(
      (resolve, reject) => {

        timer = window.setTimeout(() => {

          reject(new Error(
            "Verification timed out. Please try again."
          ));

        }, 120000);

        widgetId = api.render(container, {

          sitekey,

          action: "enquiry",

          theme: "auto",

          size: "flexible",

          appearance: "interaction-only",

          retry: "never",

          callback: (token: string) => {

            resolve(token);

          },

          "error-callback": () => {

            reject(new Error(
              "Security verification failed. Please try again."
            ));

          },

          "expired-callback": () => {

            reject(new Error(
              "Verification expired. Please try again."
            ));

          },

          "timeout-callback": () => {

            reject(new Error(
              "Verification timed out. Please try again."
            ));

          }

        });

      }
    );

  } finally {

    window.clearTimeout(timer);

    if (widgetId !== undefined) {
      api.remove(widgetId);
    }

    container.replaceChildren();

  }

}

let settingsPromise: Promise<boolean> | undefined;

function contactEnabled() {

  settingsPromise ??= getWebsiteContent().then(result => {

    const settings = result.content.settings?.find(
      item => item.item_key === "main-draft"
    )?.content;

    return settings?.enable_contact_form !== false;

  });

  return settingsPromise;

}

export async function bindEnquiry(
  form: HTMLFormElement,
  source: Source
) {

  if (form.dataset.enquiryReady) return;

  form.dataset.enquiryReady = "true";

  const button =
    form.querySelector<HTMLButtonElement>(
      'button[type="submit"]'
    );

  if (!button) return;

  button.disabled = true;

  let status = form.querySelector<HTMLElement>(
    "[data-form-status]"
  );

  if (!status) {

    status = document.createElement("p");

    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    Object.assign(status.style, {
      fontSize: "13px",
      lineHeight: "1.5",
      margin: "12px 0 0"
    });

    form.after(status);

  }

  const statusBox = status;

  const challenge = document.createElement("div");

  challenge.style.width = "100%";
  challenge.style.maxWidth = "360px";
  challenge.style.alignSelf = "center";

  statusBox.before(challenge);

  function feedback(message: string, error = false) {

    statusBox.hidden = false;
    statusBox.textContent = message;

    statusBox.style.color = source === "footer"
      ? error ? "#fda29b" : "#a6f4c5"
      : error ? "#b42318" : "#067647";

  }

  let enabled = false;
  let busy = false;

  form.addEventListener("submit", async event => {

    event.preventDefault();

    if (!enabled || busy || !form.reportValidity()) {
      return;
    }

    const values = new FormData(form);

    const name = String(values.get("name") || "").trim();
    const email = String(values.get("email") || "").trim();
    const message = String(values.get("message") || "").trim();

    if (!email || email.length > 254) {

      feedback("Enter a valid email address.", true);
      return;

    }

    if (source === "contact" && (!name || !message)) {

      feedback("Complete all required fields.", true);
      return;

    }

    busy = true;
    button.disabled = true;

    form.setAttribute("aria-busy", "true");

    const fields = Array.from(
      form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        "input, textarea"
      )
    );

    const previousReadOnly = fields.map(
      field => field.readOnly
    );

    fields.forEach(field => {
      field.readOnly = true;
    });

    try {

      feedback("Verifying your request...");

      const token = await verify(challenge);

      feedback("Sending your request...");

      const response = await fetch(

        import.meta.env.PUBLIC_SUPABASE_URL +
          "/functions/v1/submit-enquiry",

        {

          method: "POST",

          headers: {
            "Content-Type": "application/json",
            "apikey":
              import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY
          },

          body: JSON.stringify({
            name,
            email,
            message,
            source,
            token
          }),

          signal: AbortSignal.timeout(20000)

        }

      );

      const result = await response.json();

      if (!response.ok || result.success !== true) {

        throw new Error(
          result.message || "Unable to send your request."
        );

      }

      form.reset();

      feedback(

        source === "contact"
          ? "Thank you! Your message has been received."
          : source === "home"
            ? "Thank you! Your project enquiry has been received."
            : "Thank you! Your updates request has been received."

      );

    } catch (error) {

      feedback(
        error instanceof Error
          ? error.message
          : "Unable to send. Please try again.",
        true
      );

    } finally {

      busy = false;
      button.disabled = !enabled;

      form.removeAttribute("aria-busy");

      fields.forEach((field, index) => {
        field.readOnly = previousReadOnly[index];
      });

    }

  });

  if (
    new URLSearchParams(location.search)
      .get("cms-preview") === "draft"
  ) {

    feedback("Draft preview — submission disabled.");
    return;

  }

  try {

    enabled = await contactEnabled();

    button.disabled = !enabled;

    if (!enabled) {
      feedback("This form is currently unavailable.");
    }

  } catch {

    feedback(
      "Contact service unavailable. Please try again later.",
      true
    );

  }

}
