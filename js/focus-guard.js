// js/focus-guard.js — Seamless Tab / Shift+Tab, Politi-aware Cell Descriptors & Flush-on-Navigate Guard
let pendingNav = null; // { type: 'tab' | 'pointer' | 'preserve', targetDesc, sourceDesc, tabDelta, timestamp, shouldClickButton, selStart, selEnd }
let listenersInstalled = false;

function isFocusableField(el) {
  if (!el || el.disabled || el.type === "hidden") return false;
  const tag = (el.tagName || "").toUpperCase();
  if (tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA") return false;
  if (el.offsetParent === null) return false;
  return true;
}

function getAllFocusableFields(root) {
  if (!root) return [];
  return Array.from(root.querySelectorAll("input, select, textarea")).filter(isFocusableField);
}

// Sikrer at ugemte indtastninger i et aktivt felt ALTID gemmes via 'change', før brugeren skifter fane, side eller lukker vinduet!
export function flushActiveFocusedInput(root = document) {
  if (typeof document === "undefined") return;
  const active = document.activeElement;
  if (!active || active === document.body || active === document.documentElement) return;
  const tag = (active.tagName || "").toUpperCase();
  if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") return;
  if (root && root !== document && typeof root.contains === "function" && !root.contains(active)) return;
  // Undgå at forstyrre søgefelter
  if ((active.type || "").toLowerCase() === "search") return;
  try {
    active.dispatchEvent(new Event("change", { bubbles: true }));
  } catch {}
}

export function describeElement(el, root) {
  if (!el || !root || !root.contains(el)) return null;
  if (el.id) {
    return { kind: "id", id: el.id };
  }

  // Politi Test Lab: Testrunder (floor cells med data-aid + evt. data-idx)
  if (el.dataset?.aid) {
    const flCls = Array.from(el.classList).find((c) => c.startsWith("fl-"));
    if (flCls) {
      return { kind: "politi-floor", cls: flCls, aid: el.dataset.aid, idx: el.dataset.idx ?? "" };
    }
  }

  // Politi Test Lab: Prøveside & iPad-felter med data-idx (dt-agility-inp, dt-lj-inp, dt-bench-kg, dt-bench-reps, ip-*)
  if (el.dataset?.idx !== undefined) {
    const dtCls = Array.from(el.classList).find((c) => c.startsWith("dt-") || c.startsWith("ip-"));
    if (dtCls) {
      return { kind: "politi-idx", cls: dtCls, idx: String(el.dataset.idx) };
    }
  }

  // Politi Test Lab: Kravtabel-editor under Indstillinger
  if (el.dataset?.sec && el.dataset?.sex && el.dataset?.g) {
    return { kind: "politi-tbl", sec: el.dataset.sec, sex: el.dataset.sex, g: el.dataset.g };
  }

  if (el.tagName === "BUTTON") {
    if (el.dataset?.wstatus !== undefined) return { kind: "btn-data", attr: "data-wstatus", val: el.dataset.wstatus };
    if (el.dataset?.st) return { kind: "btn-data", attr: "data-st", val: el.dataset.st };
    if (el.dataset?.lasub) return { kind: "btn-data", attr: "data-lasub", val: el.dataset.lasub };
    if (el.dataset?.tfsub) return { kind: "btn-data", attr: "data-tfsub", val: el.dataset.tfsub };
    if (el.dataset?.mcat) return { kind: "btn-data", attr: "data-mcat", val: el.dataset.mcat };
  }

  const list = getAllFocusableFields(root);
  const idx = list.indexOf(el);
  if (idx >= 0) return { kind: "index", idx };
  return null;
}

export function resolveDescriptor(desc, root) {
  if (!desc || !root) return null;
  if (desc.kind === "id") return root.querySelector(`#${CSS.escape(desc.id)}`) || document.getElementById(desc.id);
  if (desc.kind === "politi-floor") {
    const idxPart = desc.idx !== "" ? `[data-idx="${CSS.escape(String(desc.idx))}"]` : "";
    return root.querySelector(`.${CSS.escape(desc.cls)}[data-aid="${CSS.escape(desc.aid)}"]${idxPart}`);
  }
  if (desc.kind === "politi-idx") {
    return root.querySelector(`.${CSS.escape(desc.cls)}[data-idx="${CSS.escape(desc.idx)}"]`);
  }
  if (desc.kind === "politi-tbl") {
    return root.querySelector(`.politi-tbl-inp[data-sec="${CSS.escape(desc.sec)}"][data-sex="${CSS.escape(desc.sex)}"][data-g="${CSS.escape(desc.g)}"]`);
  }
  if (desc.kind === "btn-data") return root.querySelector(`button[${desc.attr}="${CSS.escape(desc.val)}"]`);
  if (desc.kind === "index") {
    const list = getAllFocusableFields(root);
    return list[desc.idx] || null;
  }
  return null;
}

function findManagedContainer(el) {
  if (!el || typeof el.closest !== "function") return null;
  return el.closest("#dataContent, #overviewContent, #profileContent, #usersPageContent, #teamsFloorPageContent, #testsHubPageContent, #labPageContent");
}

// Captures whichever element currently holds focus right before a deferred DOM rebuild
export function captureCurrentFocusBeforeRender(container) {
  if (!container) return;
  if (pendingNav && Date.now() - pendingNav.timestamp <= 600 && pendingNav.shouldClickButton) {
    return;
  }
  const active = document.activeElement;
  const aTag = active?.tagName;
  if (active && (aTag === "INPUT" || aTag === "SELECT" || aTag === "TEXTAREA") && container.contains(active) && isFocusableField(active)) {
    let selStart = null, selEnd = null;
    try {
      if (typeof active.selectionStart === "number") {
        selStart = active.selectionStart;
        selEnd = active.selectionEnd;
      }
    } catch {}
    pendingNav = {
      type: pendingNav?.type === "tab" && Date.now() - pendingNav.timestamp <= 400 ? "tab" : "preserve",
      rootId: container.id,
      targetDesc: describeElement(active, container),
      selStart,
      selEnd,
      timestamp: Date.now()
    };
  }
}

export function installGlobalFocusGuard() {
  if (listenersInstalled || typeof document === "undefined") return;
  listenersInstalled = true;

  document.addEventListener(
    "keydown",
    (e) => {
      // Enter i enkeltlinje-felter gemmer straks værdien og flytter til næste felt (ligesom Excel)
      if (e.key === "Enter") {
        const active = document.activeElement;
        if (active && active.tagName === "INPUT" && (active.type || "").toLowerCase() !== "search" && (active.type || "").toLowerCase() !== "checkbox") {
          const root = findManagedContainer(active);
          if (root) {
            e.preventDefault();
            const fields = getAllFocusableFields(root);
            const curIdx = fields.indexOf(active);
            const nextEl = curIdx >= 0 ? fields[curIdx + 1] || null : null;
            pendingNav = {
              type: "tab",
              rootId: root.id,
              sourceDesc: describeElement(active, root),
              targetDesc: nextEl ? describeElement(nextEl, root) : null,
              tabDelta: 1,
              timestamp: Date.now()
            };
            try { active.dispatchEvent(new Event("change", { bubbles: true })); } catch {}
            if (nextEl && document.contains(nextEl)) {
              try { nextEl.focus(); if (typeof nextEl.select === "function") nextEl.select(); } catch {}
            }
            return;
          }
        }
      }

      if (e.key !== "Tab") return;
      const active = document.activeElement;
      const root = findManagedContainer(active);
      if (!root) return;

      const fields = getAllFocusableFields(root);
      const curIdx = fields.indexOf(active);
      if (curIdx === -1) return;

      const delta = e.shiftKey ? -1 : 1;
      const nextEl = fields[curIdx + delta] || null;
      pendingNav = {
        type: "tab",
        rootId: root.id,
        sourceDesc: describeElement(active, root),
        targetDesc: nextEl ? describeElement(nextEl, root) : null,
        tabDelta: delta,
        timestamp: Date.now()
      };
    },
    true
  );

  document.addEventListener(
    "pointerdown",
    (e) => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) return;
      const aTag = active.tagName;
      if (aTag !== "INPUT" && aTag !== "SELECT" && aTag !== "TEXTAREA") return;
      const activeRoot = findManagedContainer(active);
      if (!activeRoot || !isFocusableField(active)) return;

      if (e.target?.closest?.(".tester-dd-wrap, .mod-equip-dd-wrap, .tag-picker-wrap")) return;
      const clickedCtrl = e.target?.closest?.("input, select, textarea, button, label");
      if (!clickedCtrl || clickedCtrl === active) return;

      // Hvis brugeren klikker direkte på en navigationsknap i topbaren eller fanebaren, mens et felt har fokus,
      // tving da en synkron 'change' før klikket håndteres, så sidste tal ALDRIG går tabt!
      const targetRoot = findManagedContainer(clickedCtrl);
      if (!targetRoot || targetRoot !== activeRoot) {
        flushActiveFocusedInput(activeRoot);
        return;
      }

      const isBtn = clickedCtrl.tagName === "BUTTON";
      pendingNav = {
        type: "pointer",
        rootId: activeRoot.id,
        sourceDesc: describeElement(active, activeRoot),
        targetDesc: describeElement(clickedCtrl, activeRoot),
        shouldClickButton: isBtn,
        timestamp: Date.now()
      };
    },
    true
  );
}

export function restorePendingFocus(container) {
  if (!pendingNav || !container) return;
  const nav = pendingNav;
  pendingNav = null;

  if (Date.now() - nav.timestamp > 900) return;
  if (nav.rootId && container.id && nav.rootId !== container.id) return;

  let targetEl = resolveDescriptor(nav.targetDesc, container);

  if (!targetEl && nav.type === "tab" && nav.sourceDesc) {
    const srcEl = resolveDescriptor(nav.sourceDesc, container);
    if (srcEl) {
      const fields = getAllFocusableFields(container);
      const sIdx = fields.indexOf(srcEl);
      if (sIdx >= 0) targetEl = fields[sIdx + (nav.tabDelta || 1)] || null;
    }
  }

  if (!targetEl) return;

  if (nav.type === "pointer" && nav.shouldClickButton && targetEl.tagName === "BUTTON") {
    setTimeout(() => {
      try { targetEl.click(); } catch {}
    }, 0);
    return;
  }

  const applyFocusToTarget = () => {
    const liveTarget = container.contains(targetEl) ? targetEl : resolveDescriptor(nav.targetDesc, container);
    if (!liveTarget) return;
    try {
      liveTarget.focus({ preventScroll: true });
      if (nav.type === "tab" && typeof liveTarget.select === "function" && liveTarget.tagName === "INPUT" && (liveTarget.type || "").toLowerCase() !== "date") {
        liveTarget.select();
      } else if (liveTarget.tagName === "INPUT" || liveTarget.tagName === "TEXTAREA") {
        const t = (liveTarget.type || "").toLowerCase();
        if (t === "text" || t === "search") {
          const len = liveTarget.value?.length || 0;
          const s1 = typeof nav.selStart === "number" ? Math.min(len, nav.selStart) : len;
          const s2 = typeof nav.selEnd === "number" ? Math.min(len, nav.selEnd) : len;
          try { liveTarget.setSelectionRange(s1, s2); } catch {}
        }
      }
    } catch {}
  };

  applyFocusToTarget();
  if (nav.type === "pointer" || nav.type === "preserve") {
    requestAnimationFrame(() => {
      if (document.activeElement === document.body || !document.activeElement) {
        applyFocusToTarget();
      }
    });
  }
}
