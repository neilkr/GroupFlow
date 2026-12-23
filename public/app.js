const app = document.querySelector("#app");
const toast = document.querySelector("#toast");
const state = { user: null, projects: [], project: null, auth: "register", view: "overview" };
let toastTimer;
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const e = escapeHtml;
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const formatDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "No due date";
function notify(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 4000);
}
async function localApi(url, method = "GET", data) {
  const options = { method, headers: {} };
  if (method !== "GET") {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(data || {});
  }
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Something went wrong.");
  return result;
}
const api = window.groupflowApi || localApi;
async function refresh(projectId = state.project?.id) {
  const result = await api("/api/projects");
  state.projects = result.projects;
  if (projectId && state.projects.some(project => project.id === projectId)) {
    state.project = (await api(`/api/projects/${projectId}`)).project;
  } else state.project = null;
}
function logo() {
  return `<span class="logo-mark">g<span>.</span></span><span class="logo-name">groupflow<span>.</span></span>`;
}
function authPage() {
  const register = state.auth === "register";
  return `<main class="auth-layout">
    <section class="auth-story">
      <div class="auth-logo">${logo()}</div>
      <div class="auth-copy"><span class="eyebrow light">A LITTLE LESS GROUP CHAT CHAOS</span>
        <h1>Good work happens <em>together.</em></h1>
        <p>One calm place for your team to plan, make progress, and bring it all together.</p>
        <div class="story-card"><span class="story-icon">✳</span><div><strong>Everyone knows what's next.</strong><small>Clear tasks. Shared progress. More momentum.</small></div></div>
      </div>
      <div class="auth-footer">MADE FOR THE WORK YOU DO TOGETHER <span>✦</span></div>
    </section>
    <section class="auth-form-wrap">
      <div class="auth-form-inner"><div class="mobile-logo">${logo()}</div>
        <span class="eyebrow">YOUR TEAM WORKSPACE</span>
        <h2>${register ? "Let's get started." : "Welcome back."}</h2>
        <p class="muted">${register ? "Create your account and make group work feel lighter." : "Sign in to pick up where your team left off."}</p>
        <form id="auth-form" class="stack">
          ${register ? '<label>Your name<input name="name" required maxlength="60" autocomplete="name" placeholder="How should we call you?"></label>' : ""}
          <label>Email address<input name="email" type="email" required maxlength="254" autocomplete="email" placeholder="you@example.com"></label>
          <label>Password<input name="password" type="password" required minlength="10" maxlength="128" autocomplete="${register ? "new-password" : "current-password"}" placeholder="At least 10 characters"></label>
          <button class="button primary wide" type="submit">${register ? "Create account" : "Sign in"} <span>↗</span></button>
        </form>
        <p class="auth-switch">${register ? "Already have an account?" : "New to GroupFlow?"} <button class="text-button" data-action="toggle-auth">${register ? "Sign in" : "Create an account"}</button></p>
        <p class="privacy-note">Your projects are private to the people you invite.</p>
      </div>
    </section>
  </main>`;
}
function sidebar() {
  return `<aside class="sidebar">
    <div class="brand">${logo()}</div><div class="workspace-label">WORKSPACE <span>✦</span></div>
    <button class="nav-item ${state.view === "overview" ? "active" : ""}" data-action="overview"><span class="nav-icon">▦</span> Overview</button>
    <div class="sidebar-section"><span>YOUR PROJECTS</span><button aria-label="Create project" data-action="new-project">+</button></div>
    <div class="project-nav">${state.projects.length ? state.projects.map(project => `<button class="nav-project ${state.project?.id === project.id ? "selected" : ""}" data-action="open-project" data-id="${project.id}"><span class="project-dot"></span><span>${e(project.name)}</span></button>`).join("") : '<p class="side-empty">Your projects will show up here.</p>'}</div>
    <button class="join-side" data-action="join">↗ <span>Join a project</span></button>
    <div class="sidebar-bottom"><div class="avatar">${e(initials(state.user.name))}</div><div class="user-info"><strong>${e(state.user.name)}</strong><small>Personal workspace</small></div><button class="signout" data-action="logout" title="Sign out" aria-label="Sign out">↪</button></div>
  </aside>`;
}
function projectCard(project, index) {
  const progress = project.total ? Math.round(project.done / project.total * 100) : 0;
  return `<button class="project-card" data-action="open-project" data-id="${project.id}">
    <div class="card-top"><span class="project-symbol tone-${index % 3}">${["✳", "✦", "◇"][index % 3]}</span><span class="card-arrow">↗</span></div>
    <div class="card-content"><span class="mini-label">TEAM PROJECT</span><h3>${e(project.name)}</h3><p>${e(project.description || "A little space for big ideas.")}</p></div>
    <div class="progress-label"><span>Progress</span><strong>${progress}%</strong></div><progress class="progress-track" value="${progress}" max="100" aria-label="Project progress"></progress>
    <div class="card-bottom"><span>◷ &nbsp;${e(formatDate(project.deadline))}</span><span>${project.done}/${project.total} tasks</span></div>
  </button>`;
}
function overview() {
  const allTasks = state.projects.reduce((sum, project) => sum + project.total, 0);
  const done = state.projects.reduce((sum, project) => sum + project.done, 0);
  return `<div class="page-head"><div><div class="breadcrumb">WORKSPACE <span>/</span> OVERVIEW</div><h1>Good to see you, ${e(state.user.name.split(" ")[0])} <span class="wave">✳</span></h1><p>Here's what's happening across your projects.</p></div><button class="button primary" data-action="new-project">+ <span>New project</span></button></div>
    <section class="welcome-banner"><div><span class="eyebrow light">A BETTER WAY TO WORK TOGETHER</span><h2>Big ideas. <em>Better together.</em></h2><p>Bring your team, tasks, and ideas into one shared space.</p><button class="banner-button" data-action="new-project">Start a project <span>↗</span></button></div><div class="banner-art" aria-hidden="true"><div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div><div class="art-flower">✳</div><div class="art-sparkle">✦</div><div class="art-tag">MADE FOR TEAMWORK</div></div></section>
    <div class="stats-grid"><div class="stat"><span class="stat-icon mint">▦</span><div><small>ACTIVE PROJECTS</small><strong>${state.projects.length}</strong></div></div><div class="stat"><span class="stat-icon lavender">◷</span><div><small>OPEN TASKS</small><strong>${allTasks - done}</strong></div></div><div class="stat"><span class="stat-icon peach">✓</span><div><small>COMPLETED TASKS</small><strong>${done}</strong></div></div></div>
    <div class="section-heading"><div><span class="eyebrow">YOUR WORK, ALL IN ONE PLACE</span><h2>Your projects <span class="count">${state.projects.length}</span></h2></div><button class="subtle-button" data-action="join">Have a code? Join a project ↗</button></div>
    ${state.projects.length ? `<div class="cards-grid">${state.projects.map(projectCard).join("")}<button class="new-card" data-action="new-project"><span>+</span><strong>Create a project</strong><small>Make room for your next big idea</small></button></div>` : `<div class="empty-state"><div class="empty-icon">✳</div><h3>Great things start here.</h3><p>Create your first project or join a teammate with an invite code.</p><div class="empty-actions"><button class="button primary" data-action="new-project">+ Create a project</button><button class="button secondary" data-action="join">Join a project</button></div></div>`}`;
}
function projectView() {
  const p = state.project;
  const done = p.tasks.filter(task => task.status === "done");
  const open = p.tasks.filter(task => task.status !== "done");
  const overdue = open.filter(task => task.due && task.due < today()).length;
  const progress = p.tasks.length ? Math.round(done.length / p.tasks.length * 100) : 0;
  return `<div class="page-head"><div><div class="breadcrumb"><button data-action="overview">WORKSPACE</button> <span>/</span> ${e(p.name.toUpperCase())}</div><h1>${e(p.name)} <span class="wave">✳</span></h1><p>${e(p.description || "Your shared space for getting things done.")}</p></div><button class="button primary" data-action="new-task">+ <span>Add task</span></button></div>
    <div class="project-hero"><div><span class="eyebrow light">PROJECT SNAPSHOT</span><h2>Making progress, together.</h2><p>${done.length} of ${p.tasks.length} tasks completed · ${overdue ? `${overdue} overdue` : "No overdue tasks"}</p><progress class="hero-progress" value="${progress}" max="100" aria-label="Project progress"></progress></div><div class="hero-percent">${progress}<small>%</small><span>COMPLETE</span></div></div>
    <div class="project-layout"><div>
      <div class="section-heading task-heading"><div><span class="eyebrow">THE GAME PLAN</span><h2>Tasks <span class="count">${p.tasks.length}</span></h2></div><button class="subtle-button" data-action="new-task">+ Add a task</button></div>
      ${p.tasks.length ? `<div class="task-list">${p.tasks.map(task => `<article class="task"><div class="task-main"><span class="task-check ${task.status === "done" ? "checked" : ""}">${task.status === "done" ? "✓" : ""}</span><div><h3>${e(task.title)}</h3><p>${e(task.assignee || "Unassigned")} <span>·</span> <span class="${task.status !== "done" && task.due && task.due < today() ? "overdue" : ""}">${e(formatDate(task.due))}${task.status !== "done" && task.due && task.due < today() ? " · Overdue" : ""}</span></p></div></div><div class="task-right"><span class="status ${task.status}">${{ todo: "To do", doing: "In progress", done: "Done" }[task.status]}</span><button class="edit-task" data-action="edit-task" data-id="${task.id}" aria-label="Update ${e(task.title)}">↗</button></div></article>`).join("")}</div>` : `<div class="empty-state small"><div class="empty-icon">☷</div><h3>No tasks just yet.</h3><p>Break the work into small steps and assign an owner.</p><button class="button secondary" data-action="new-task">+ Add your first task</button></div>`}
      <div class="section-heading contribution-heading"><div><span class="eyebrow">THE WORK BEHIND THE WORK</span><h2>Contributions</h2></div><button class="subtle-button" data-action="copy-summary">Copy project summary ↗</button></div>
      <div class="contributions"><p class="contribution-note">A record of completed work, not a measure of effort or a ranking of people.</p>${done.length ? done.map(task => `<div class="contribution"><span class="contribution-check">✓</span><div><strong>${e(task.title)}</strong><p>Marked complete by ${e(task.completed_by_name || "a team member")}${task.assignee ? ` · assigned to ${e(task.assignee)}` : ""}</p>${task.contribution ? `<blockquote>${e(task.contribution)}</blockquote>` : '<p class="no-note">No contribution note added.</p>'}</div></div>`).join("") : '<p class="no-contributions">Completed tasks and their notes will appear here.</p>'}</div>
    </div><aside class="project-aside"><div class="info-card"><div class="info-icon">✦</div><h3>Better together</h3><p>Invite your teammates so everyone can see the plan and update their work.</p><button class="button secondary wide" data-action="copy-invite">Copy invite code ↗</button><small>Anyone with this code can join. Share it privately.</small></div><div class="info-card team-card"><div class="team-heading"><h3>Your team</h3><span class="count">${p.members.length}</span></div>${p.members.map(member => `<div class="team-member"><div class="avatar">${e(initials(member.name))}</div><span>${e(member.name)}${member.id === state.user.id ? " (you)" : ""}</span></div>`).join("")}</div><div class="deadline-card"><span>◷</span><div><small>PROJECT DEADLINE</small><strong>${e(formatDate(p.deadline))}</strong></div></div></aside></div>`;
}
function render() {
  if (!state.user) { app.innerHTML = authPage(); return; }
  app.innerHTML = `<div class="app-shell">${sidebar()}<main class="main-content"><div class="topbar"><span>YOUR SPACE TO MAKE THINGS HAPPEN <span>✦</span></span><div><span class="top-greeting">Let's do great things</span><div class="avatar small-avatar">${e(initials(state.user.name))}</div></div></div><div class="content">${state.view === "project" && state.project ? projectView() : overview()}</div><footer>MADE FOR MAKING THINGS HAPPEN <span>✳</span> TOGETHER</footer></main></div><dialog id="modal"></dialog>`;
}
function openModal(title, subtitle, content, formId, submitLabel) {
  const modal = document.querySelector("#modal");
  modal.innerHTML = `<div class="modal-head"><div><span class="eyebrow">GROUPFLOW WORKSPACE</span><h2>${e(title)}</h2><p>${e(subtitle)}</p></div><button class="close-modal" data-action="close-modal" aria-label="Close">×</button></div><form id="${formId}" class="stack">${content}<div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button primary">${e(submitLabel)} ↗</button></div></form>`;
  modal.showModal();
}
function showProjectModal() {
  openModal("Start something great.", "Give your team a place to bring their ideas together.", '<label>Project name<input name="name" maxlength="100" required placeholder="e.g. Climate change presentation"></label><label>What are you working on?<textarea name="description" maxlength="1000" placeholder="A short description of your project"></textarea></label><label>Project deadline <span class="optional">OPTIONAL</span><input type="date" name="deadline"></label>', "project-form", "Create project");
}
function showJoinModal() {
  openModal("Join your team.", "Ask a teammate for the project's invite code.", '<label>Invite code<input name="invite" required maxlength="32" minlength="32" placeholder="Paste your invite code" autocomplete="off"></label>', "join-form", "Join project");
}
function showTaskModal(task) {
  const members = state.project.members.map(member => `<option value="${e(member.id)}" ${String(task?.assignee_id) === String(member.id) ? "selected" : ""}>${e(member.name)}</option>`).join("");
  if (!task) return openModal("Add a task.", "A clear next step makes all the difference.", `<label>Task name<input name="title" maxlength="160" required placeholder="What needs to be done?"></label><label>Assign to<select name="assignee"><option value="">Unassigned</option>${members}</select></label><label>Due date <span class="optional">OPTIONAL</span><input type="date" name="due"></label>`, "task-form", "Add task");
  return openModal("Update task.", "Keep the plan up to date for your team.", `<input type="hidden" name="taskId" value="${task.id}"><label>Task name<input name="title" maxlength="160" required value="${e(task.title)}"></label><label>Assign to<select name="assignee"><option value="">Unassigned</option>${members}</select></label><label>Due date <span class="optional">OPTIONAL</span><input type="date" name="due" value="${e(task.due)}"></label><label>Status<select name="status"><option value="todo" ${task.status === "todo" ? "selected" : ""}>To do</option><option value="doing" ${task.status === "doing" ? "selected" : ""}>In progress</option><option value="done" ${task.status === "done" ? "selected" : ""}>Done</option></select></label><label>Contribution note <span class="optional">OPTIONAL</span><textarea name="contribution" maxlength="2000" placeholder="Describe what was completed or paste a link to the work.">${e(task.contribution)}</textarea></label><p class="form-hint">Marking a task done records who marked it complete. Anyone on the project can update it.</p>`, "update-form", "Save changes");
}
function summary() {
  const p = state.project;
  const completed = p.tasks.filter(task => task.status === "done");
  return `${p.name}\n${p.description}\nDeadline: ${p.deadline || "Not set"}\n\nCOMPLETED WORK\n${completed.length ? completed.map(task => `- ${task.title} (assigned: ${task.assignee || "unassigned"}; completed by: ${task.completed_by_name || "unknown"})${task.contribution ? `\n  ${task.contribution}` : ""}`).join("\n") : "None yet."}\n\nOPEN WORK\n${p.tasks.filter(task => task.status !== "done").map(task => `- ${task.title} (${task.assignee || "unassigned"}; due: ${task.due || "not set"}; ${task.status === "doing" ? "in progress" : "to do"})`).join("\n") || "None."}`;
}
async function copy(value, message) {
  if (!navigator.clipboard) throw new Error("Copy is unavailable here. Use HTTPS or localhost.");
  await navigator.clipboard.writeText(value);
  notify(message);
}
app.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  try {
    if (action === "toggle-auth") { state.auth = state.auth === "register" ? "login" : "register"; render(); }
    if (action === "new-project") showProjectModal();
    if (action === "join") showJoinModal();
    if (action === "close-modal") document.querySelector("#modal").close();
    if (action === "overview") { state.view = "overview"; state.project = null; await refresh(null); render(); }
    if (action === "open-project") { await refresh(Number(button.dataset.id)); state.view = "project"; render(); }
    if (action === "new-task") showTaskModal();
    if (action === "edit-task") showTaskModal(state.project.tasks.find(task => task.id === Number(button.dataset.id)));
    if (action === "copy-invite") await copy(state.project.invite, "Invite code copied. Share it privately with your team.");
    if (action === "copy-summary") await copy(summary(), "Project summary copied.");
    if (action === "logout") { await api("/api/logout", "POST"); state.user = null; state.project = null; state.projects = []; state.auth = "login"; render(); }
  } catch (error) { notify(error.message); }
});
app.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    if (form.id === "auth-form") {
      const result = await api(`/api/${state.auth}`, "POST", values);
      if (result.requiresConfirmation) {
        state.auth = "login";
        render();
        notify("Account created. Check your email to confirm it before signing in.");
        return;
      }
      state.user = result.user;
      state.view = "overview"; await refresh(null); render(); return;
    }
    if (form.id === "project-form") {
      state.project = (await api("/api/projects", "POST", values)).project;
      await refresh(state.project.id); state.view = "project"; notify("Project created.");
    } else if (form.id === "join-form") {
      state.project = (await api("/api/join", "POST", values)).project;
      await refresh(state.project.id); state.view = "project"; notify("You joined the project.");
    } else if (form.id === "task-form") {
      values.assignee = values.assignee || null;
      state.project = (await api(`/api/projects/${state.project.id}/tasks`, "POST", values)).project;
      await refresh(state.project.id); notify("Task added.");
    } else if (form.id === "update-form") {
      values.assignee = values.assignee || null;
      state.project = (await api(`/api/projects/${state.project.id}/tasks/${values.taskId}`, "PATCH", values)).project;
      await refresh(state.project.id); notify("Task updated.");
    }
    render();
  } catch (error) { notify(error.message); submit.disabled = false; }
});
async function start() {
  try {
    state.user = (await api("/api/session")).user;
    if (state.user) await refresh(null);
    render();
  } catch (error) { app.innerHTML = '<div class="loading">Unable to connect to GroupFlow. Please refresh the page.</div>'; notify(error.message); }
}
setInterval(async () => {
  if (!state.user || document.hidden || document.querySelector("dialog[open]") || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
  try { await refresh(); if (!document.querySelector("dialog[open]")) render(); } catch (error) { notify(`Sync failed: ${error.message}`); }
}, 15000);
start();
