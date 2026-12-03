"use strict";

const gallery = document.getElementById("examples");
const viewpoint = document.getElementById("viewpoint");
const note = document.getElementById("view-note");
const taskMenu = document.getElementById("track");
const modelSearch = document.getElementById("model-search");

function showView() {
    gallery.dataset.view = viewpoint.value;
    note.hidden = viewpoint.value !== "water";
}
viewpoint.addEventListener("change", showView);
showView();

gallery.querySelectorAll("a[data-task]").forEach((tile) => {
    tile.addEventListener("click", () => {
        const chosen = tile.dataset.task;
        if (![...taskMenu.options].some((option) => option.value === chosen)) return;
        modelSearch.value = "";
        taskMenu.value = chosen;
        taskMenu.dispatchEvent(new Event("change"));
    });
});
