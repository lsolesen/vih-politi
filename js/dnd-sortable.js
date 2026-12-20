// js/dnd-sortable.js — Letvægts HTML5 Drag-and-Drop sorteringshjælper til Politi Test Lab
export function attachDragSort({ container, itemSelector, handleSelector = ".drag-grip", idAttr = "data-dndid", onReorder } = {}) {
  if (!container) return;
  const items = Array.from(container.querySelectorAll(itemSelector));
  if (items.length < 2) return;
  let draggedId = null;
  items.forEach((el) => {
    const handle = el.querySelector(handleSelector) || el;
    handle.draggable = true;
    handle.ondragstart = () => { draggedId = el.getAttribute(idAttr); };
    el.ondragover = (e) => { if (draggedId) e.preventDefault(); };
    el.ondrop = (e) => {
      e.preventDefault();
      const targetId = el.getAttribute(idAttr);
      if (draggedId && targetId && draggedId !== targetId && typeof onReorder === "function") {
        onReorder(draggedId, targetId);
      }
      draggedId = null;
    };
  });
}
