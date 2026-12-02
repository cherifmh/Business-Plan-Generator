export const projectSteps = [
  { id: 1, title: "Promoteur" },
  { id: 2, title: "Qualifications" },
  { id: 3, title: "Projet" },
  { id: 4, title: "Crédit" },
  { id: 5, title: "Centrale des risques" },
  { id: 6, title: "Investissement" },
  { id: 7, title: "Marché et exploitation" },
  { id: 8, title: "Rentabilité et croisière" },
  { id: 9, title: "Analyse FFOM" },
  { id: 10, title: "Conclusion et relecture" },
];

export function readProjectStep(demo = false) {
  try {
    const value = demo ? sessionStorage.getItem("bpg_demo_step")
      : localStorage.getItem("bpg_draft_step") ?? sessionStorage.getItem("bpg_current_step");
    const step = Number(value);
    return Number.isInteger(step) && step >= 1 && step <= projectSteps.length ? step : 1;
  } catch {
    return 1;
  }
}

export function saveProjectStep(step: number, demo = false) {
  try {
    if (demo) sessionStorage.setItem("bpg_demo_step", String(step));
    else {
      localStorage.setItem("bpg_draft_step", String(step));
      sessionStorage.removeItem("bpg_current_step");
    }
  } catch {
    // La navigation reste possible lorsque le navigateur refuse le stockage.
  }
}
