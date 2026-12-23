import { createClient } from "@supabase/supabase-js";
import "../../public/styles.css";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const app = document.querySelector("#app");

function isPublicConfig(projectUrl, publishableKey) {
  try {
    const parsed = new URL(projectUrl);
    if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".supabase.co") || parsed.origin !== projectUrl) return false;
    if (publishableKey.startsWith("sb_publishable_")) return true;
    if (publishableKey.startsWith("sb_secret_")) return false;
    const payload = JSON.parse(atob(publishableKey.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role === "anon";
  } catch {
    return false;
  }
}

if (!isPublicConfig(url, key)) {
  app.textContent = "GroupFlow is not configured. Set the Supabase project URL and publishable key before building.";
} else {
  const client = createClient(url, key);
  const currentUser = user => user ? {
    id: user.id,
    email: user.email,
    name: (typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim().slice(0, 60)) || "Team member"
  } : null;
  const resultOrThrow = result => {
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };
  const rpc = async (name, args = {}) => resultOrThrow(await client.rpc(name, args));

  window.groupflowApi = async (endpoint, method = "GET", input = {}) => {
    if (endpoint === "/api/session" && method === "GET") {
      const { session } = resultOrThrow(await client.auth.getSession());
      return { user: currentUser(session?.user) };
    }
    if (endpoint === "/api/register" && method === "POST") {
      const response = resultOrThrow(await client.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: { data: { name: input.name.trim() }, emailRedirectTo: location.href.split("?")[0].split("#")[0] }
      }));
      if (!response.session) return { requiresConfirmation: true };
      return { user: currentUser(response.user) };
    }
    if (endpoint === "/api/login" && method === "POST") {
      const response = resultOrThrow(await client.auth.signInWithPassword({ email: input.email.trim(), password: input.password }));
      return { user: currentUser(response.user) };
    }
    if (endpoint === "/api/logout" && method === "POST") {
      resultOrThrow(await client.auth.signOut());
      return { ok: true };
    }
    if (endpoint === "/api/projects" && method === "GET") return { projects: await rpc("gf_projects") };
    if (endpoint === "/api/projects" && method === "POST") return {
      project: await rpc("gf_create_project", { project_name: input.name, project_description: input.description, project_deadline: input.deadline || null })
    };
    if (endpoint === "/api/join" && method === "POST") return { project: await rpc("gf_join", { code: input.invite.trim().toLowerCase() }) };
    const match = /^\/api\/projects\/(\d+)(?:\/tasks(?:\/(\d+))?)?$/.exec(endpoint);
    if (!match) throw new Error("Unknown request.");
    const pid = Number(match[1]);
    if (method === "GET" && !endpoint.includes("/tasks")) return { project: await rpc("gf_project", { pid }) };
    if (method === "POST" && endpoint.endsWith("/tasks")) return {
      project: await rpc("gf_add_task", { pid, task_title: input.title, assignee: input.assignee, task_due: input.due || null })
    };
    if (method === "PATCH" && match[2]) return {
      project: await rpc("gf_update_task", {
        pid, tid: Number(match[2]), task_title: input.title, assignee: input.assignee,
        task_due: input.due || null, task_status: input.status, note: input.contribution
      })
    };
    throw new Error("Unknown request.");
  };
  import("../../public/app.js").catch(error => {
    console.error("Could not load GroupFlow:", error);
    app.textContent = "Could not load GroupFlow. Please refresh the page.";
  });
}
