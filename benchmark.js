"use strict";

const tracks = {
    cls: ["Frame classification", "Classify each frame as rip present or absent. F₂ weights recall more heavily than precision."],
    det: ["Axis-aligned detection", "Locate rips with manually annotated tight boxes. F₂@50 uses a 0.50 IoU match threshold."],
    obb: ["Oriented detection", "Locate rips with rotated boxes. F₂@50 uses a 0.50 rotated-polygon IoU match threshold."],
    inst: ["Instance segmentation", "Delineate each rip separately. F₂@50 uses a 0.50 mask IoU match threshold."],
    sem: ["Semantic segmentation", "Label rip, water, land and sky. Ranked by the rip class IoU."],
    pan: ["Panoptic segmentation", "Combine rip instances with surrounding semantic classes. Ranked by rip-class panoptic quality."],
    video: ["Video instance segmentation", "Supplementary reference runs with different temporal settings. Scored per frame, not with a track-level metric."]
};
const pick = (id) => document.getElementById(id);
const task = pick("track");
const protocol = pick("protocol");
const search = pick("model-search");
const download = pick("export");
const board = pick("board");
let data, visible = [], sortIndex = 0, ascending = false;

function node(tag, value) {
    const n = document.createElement(tag);
    if (value !== undefined) n.textContent = value;
    return n;
}
function selectOptions(element, options) {
    element.replaceChildren(...options.map(([value, name]) => new Option(name, value)));
}
function setupTrack() {
    const groups = new Set(data[task.value].rows.map((entry) => entry[1]));
    const names = {"Main":"Main (video frames only)", "+add":"+add (includes training stills)", "Earlier protocol + additional stills":"Earlier protocol + additional stills"};
    const preferred = ["Main", "+add", "Earlier protocol + additional stills", "Temporal reference", "Image reference", "External run", "RipVIS training reference"];
    const ordering = [...preferred.filter((g) => groups.has(g)), ...[...groups].filter((g) => !preferred.includes(g))];
    selectOptions(protocol, ordering.map((g) => [g, names[g] || g]));
    sortIndex = 0;
    ascending = false;
    render();
}
function render() {
    const track = data[task.value];
    const q = search.value.trim().toLowerCase();
    const ranked = track.rows.filter((row) => row[1] === protocol.value).sort((a, b) => {
        const x = a[sortIndex + 2], y = b[sortIndex + 2];
        if (x == null || y == null) return x == null ? (y == null ? a[0].localeCompare(b[0]) : 1) : -1;
        return (ascending ? x - y : y - x) || a[0].localeCompare(b[0]);
    });
    visible = ranked.filter((row) => row[0].toLowerCase().includes(q));
    pick("track-note").textContent = tracks[task.value][1] + " Confidence intervals, where reported, use a video-level bootstrap for the primary metric.";
    pick("table-source").href = track.source;
    pick("result-count").textContent = visible.length + " of " + ranked.length + " runs in this protocol.";
    const head = node("tr");
    ["Model / configuration", "Protocol"].forEach((label) => {
        const th = node("th", label);
        th.scope = "col";
        head.append(th);
    });
    track.columns.forEach((name, i) => {
        const th = node("th");
        th.scope = "col";
        th.className = "metric";
        if (i === sortIndex) th.setAttribute("aria-sort", ascending ? "ascending" : "descending");
        const button = node("button", name + (i === sortIndex ? (ascending ? " ↑" : " ↓") : ""));
        button.type = "button";
        button.dataset.metric = i;
        button.addEventListener("click", () => {
            ascending = sortIndex === i ? !ascending : false;
            sortIndex = i;
            render();
            board.querySelector('button[data-metric="' + i + '"]').focus();
        });
        th.append(button);
        head.append(th);
    });
    board.tHead.replaceChildren(head);
    board.tBodies[0].replaceChildren(...visible.map(([model, group, ...metrics]) => {
        const row = node("tr");
        const name = node("th", model);
        name.scope = "row";
        row.append(name, node("td", group));
        metrics.forEach((metric, i) => {
            const value = metric == null ? "—" : (track.columns[i] === "FPS" ? String(metric) : metric.toFixed(3));
            const cell = node("td", value);
            cell.className = "score";
            row.append(cell);
        });
        return row;
    }));
    if (!visible.length) {
        const row = node("tr");
        const cell = node("td", "No runs match this filter.");
        cell.colSpan = track.columns.length + 2;
        row.append(cell);
        board.tBodies[0].append(row);
    }
    download.disabled = visible.length === 0;
}
download.addEventListener("click", () => {
    const quote = (value) => '"' + String(value ?? "").replaceAll('"', '""') + '"';
    const rows = [["Model / configuration", "Protocol", ...data[task.value].columns], ...visible];
    const csv = rows.map((row) => row.map(quote).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], {type:"text/csv;charset=utf-8"}));
    const link = node("a");
    link.href = url;
    link.download = "ripbench-" + task.value + "-baselines.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});
task.addEventListener("change", setupTrack);
protocol.addEventListener("change", () => { sortIndex = 0; ascending = false; render(); });
search.addEventListener("input", render);
fetch("./results.json?v=public").then((response) => {
    if (!response.ok) throw new Error("Missing leaderboard data");
    return response.json();
}).then((results) => {
    data = results;
    selectOptions(task, Object.entries(tracks).map(([id, [label]]) => [id, label]));
    setupTrack();
}).catch(() => {
    pick("result-count").textContent = "The results could not be loaded. Use the paper tables below.";
    [task, protocol, search, download].forEach((element) => { element.disabled = true; });
});
