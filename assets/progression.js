(() => {
  "use strict";

  const charts = Array.from(document.querySelectorAll(".progression-chart"));
  if (!charts.length) return;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function toChartPoint(svg, event) {
    const rect = svg.getBoundingClientRect();
    const {width, height} = svg.viewBox.baseVal;
    return {
      x: (event.clientX - rect.left) * width / rect.width,
      y: (event.clientY - rect.top) * height / rect.height,
    };
  }

  function currentTooltipTranslate(tooltip) {
    const value = getComputedStyle(tooltip).translate;
    if (!value || value === "none") return [0, 0];
    const [x, y] = value.split(/\s+/);
    return [parseFloat(x) || 0, parseFloat(y) || 0];
  }

  function resetTooltipShift(tooltip) {
    tooltip._shiftAnimation?.cancel();
    tooltip._shiftAnimation = null;
  }

  function shiftTooltip(tooltip, left, top) {
    const oldLeft = parseFloat(tooltip.style.left) || 0;
    const oldTop = parseFloat(tooltip.style.top) || 0;
    const [currentX, currentY] = currentTooltipTranslate(tooltip);
    const offsetX = currentX + oldLeft - left;
    const offsetY = currentY + oldTop - top;
    tooltip._shiftAnimation?.cancel();
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    const animation = tooltip.animate(
      [
        {translate: `${offsetX}px ${offsetY}px`},
        {translate: "0px 0px"},
      ],
      {duration: 180, easing: "cubic-bezier(.2,.7,.25,1)"},
    );
    animation.onfinish = () => {
      if (tooltip._shiftAnimation === animation) tooltip._shiftAnimation = null;
    };
    tooltip._shiftAnimation = animation;
  }

  function placeTooltip(svg, tooltip, point) {
    const svgRect = svg.getBoundingClientRect();
    const box = svg.parentElement.getBoundingClientRect();
    const {width, height} = svg.viewBox.baseVal;
    const x = svgRect.left - box.left + point.x * svgRect.width / width;
    const y = svgRect.top - box.top + point.y * svgRect.height / height;
    const padding = 8;
    const gap = 10;
    const tipWidth = tooltip.offsetWidth;
    const tipHeight = tooltip.offsetHeight;
    const besideRight = x + gap + tipWidth <= box.width - padding;
    const side = besideRight ? "right" : "left";
    const wasVisible = tooltip.classList.contains("is-visible");
    const previousSide = tooltip.dataset.side;
    const beside = besideRight ? x + gap : x - gap - tipWidth;
    const left = Math.max(padding, Math.min(box.width - tipWidth - padding, beside));
    const top = Math.max(padding, Math.min(box.height - tipHeight - padding, y - tipHeight / 2));
    if (!wasVisible) resetTooltipShift(tooltip);
    if (wasVisible && previousSide && previousSide !== side) {
      shiftTooltip(tooltip, left, top);
    } else {
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    }
    tooltip.dataset.side = side;
    tooltip.classList.add("is-visible");
  }

  function bindInspection(svg, tooltip, inspect, hide, move) {
    svg.setAttribute("tabindex", "0");
    svg.setAttribute("aria-describedby", tooltip.id);
    svg.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "touch") inspect(event);
    });
    svg.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch") return;
      const next = event.relatedTarget;
      if (next instanceof Node && tooltip.contains(next)) return;
      hide();
    });
    svg.addEventListener("click", (event) => {
      if (event.detail) inspect(event);
    });
    svg.addEventListener("blur", hide);
    svg.addEventListener("keydown", (event) => {
      if (event.key === "Escape") hide();
      else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowRight" ? 1 : -1);
      }
    });
    document.addEventListener("pointerdown", (event) => {
      if (!svg.contains(event.target) && !tooltip.contains(event.target)) hide();
    });
    tooltip.addEventListener("pointerleave", (event) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node && svg.contains(next))) hide();
    });
  }

  for (const svg of charts) {
    const tooltip = document.getElementById(svg.dataset.tooltip);
    if (!tooltip) continue;

    const points = Array.from(svg.querySelectorAll(".progression-datum"), (group) => {
      const title = group.querySelector("title");
      if (title) title.remove();
      return {
        group,
        x: Number(group.dataset.x),
        y: Number(group.dataset.y),
        method: group.dataset.method,
        date: group.dataset.dateLabel,
        value: group.dataset.value || "",
        record: group.dataset.record === "1",
        excluded: group.dataset.excluded === "1",
        reason: group.dataset.reason || "",
        link: group.closest(".progression-link")?.getAttribute("href") || "",
      };
    }).sort((a, b) => a.x - b.x || a.y - b.y);
    if (!points.length) continue;
    const metric = svg.dataset.metric;

    const heading = element("strong", "complexity-tooltip-heading");
    const dateLine = element("div", "complexity-tooltip-metric");
    const valueLine = element("div", "complexity-tooltip-metric");
    const bestLine = element("div", "progression-tooltip-best");
    bestLine.textContent = "New best so far";
    const tooltipHint = element("span", "progression-tooltip-hint", "Click to open ↗");
    tooltip.replaceChildren(heading, dateLine, valueLine, bestLine, tooltipHint);

    let activePoint = -1;

    function fillTooltip(point) {
      heading.textContent = point.method;
      dateLine.textContent = `arXiv submission · ${point.date}`;
      valueLine.textContent = point.excluded ? `Excluded · ${point.reason}` : `${metric} · ${point.value}`;
      bestLine.hidden = !point.record;
      tooltipHint.hidden = !point.link;
    }

    function showPoint(index) {
      if (activePoint !== index) {
        points[activePoint]?.group.classList.remove("is-inspected");
        activePoint = index;
        points[index].group.classList.add("is-inspected");
        fillTooltip(points[index]);
      }
      placeTooltip(svg, tooltip, points[index]);
    }

    function hide() {
      points[activePoint]?.group.classList.remove("is-inspected");
      activePoint = -1;
      resetTooltipShift(tooltip);
      tooltip.classList.remove("is-visible");
    }

    function inspect(event) {
      const hit = event.target instanceof Element ? event.target.closest(".progression-datum") : null;
      if (hit) {
        const index = points.findIndex((point) => point.group === hit);
        if (index >= 0) {
          showPoint(index);
          return;
        }
      }
      const pointer = toChartPoint(svg, event);
      const rect = svg.getBoundingClientRect();
      const scaleX = rect.width / svg.viewBox.baseVal.width;
      const scaleY = rect.height / svg.viewBox.baseVal.height;
      let nearest = -1;
      let distance = 12 ** 2;
      points.forEach((point, index) => {
        const gap = ((point.x - pointer.x) * scaleX) ** 2 + ((point.y - pointer.y) * scaleY) ** 2;
        if (gap <= distance) {
          nearest = index;
          distance = gap;
        }
      });
      if (nearest < 0) hide();
      else showPoint(nearest);
    }

    function openActive() {
      const link = points[activePoint]?.group.closest(".progression-link");
      if (link) window.open(link.getAttribute("href"), "_blank", "noopener,noreferrer");
    }

    svg.addEventListener("click", (event) => {
      if (event.button !== 0 || activePoint < 0) return;
      if (event.target instanceof Element && event.target.closest(".progression-link")) return;
      openActive();
    });
    tooltip.addEventListener("click", (event) => {
      if (event.button !== 0 || activePoint < 0) return;
      openActive();
    });

    bindInspection(svg, tooltip, inspect, hide, (step) => {
      const next = Math.max(0, Math.min(points.length - 1, activePoint < 0 ? 0 : activePoint + step));
      showPoint(next);
    });
    svg.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && activePoint >= 0) {
        event.preventDefault();
        openActive();
      }
    });
  }
})();
