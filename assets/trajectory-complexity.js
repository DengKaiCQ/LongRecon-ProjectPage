(() => {
  "use strict";

  const cdf = document.getElementById("complexity-cdf");
  const scatter = document.getElementById("complexity-scatter");
  const cdfTip = document.getElementById("complexity-cdf-tooltip");
  const scatterTip = document.getElementById("complexity-scatter-tooltip");
  const legend = document.querySelector(".complexity-legend");
  const svgNS = "http://www.w3.org/2000/svg";
  const plot = {left: 60, right: 459, top: 22, bottom: 216, maxAngle: 150};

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

  const curves = Array.from(cdf.querySelectorAll(".complexity-curve"), (curve) => {
    curve.setAttribute("pathLength", "1");
    const group = Array.from(curve.classList).find((name) => name.startsWith("cg-"));
    const label = legend.querySelector(`.${group}`).textContent.trim().replace(/\s+\(\d+\)$/, "");
    const points = curve.getAttribute("points").trim().split(/\s+/).map((pair) => pair.split(",").map(Number));
    return {group, label, points};
  });

  const crosshair = document.createElementNS(svgNS, "line");
  crosshair.setAttribute("class", "complexity-crosshair");
  crosshair.setAttribute("y1", plot.top);
  crosshair.setAttribute("y2", plot.bottom);
  crosshair.setAttribute("aria-hidden", "true");
  cdf.append(crosshair);

  const band = document.createElementNS(svgNS, "rect");
  band.setAttribute("class", "complexity-cdf-band");
  band.setAttribute("x", plot.left);
  band.setAttribute("y", plot.top);
  band.setAttribute("width", 0);
  band.setAttribute("height", plot.bottom - plot.top);
  band.setAttribute("aria-hidden", "true");
  cdf.insertBefore(band, cdf.querySelector(".complexity-gridline"));

  const heading = element("strong", "complexity-tooltip-heading");
  const cdfValues = element("dl", "complexity-tooltip-values");
  for (const curve of curves) {
    const item = element("div", curve.group);
    const key = element("dt");
    key.append(element("span", "complexity-tooltip-dot"), document.createTextNode(curve.label));
    curve.value = element("dd");
    item.append(key, curve.value);
    cdfValues.append(item);
  }
  cdfTip.append(heading, cdfValues);
  let activeAngle = -1;
  let cdfX = plot.left;
  let cdfTargetX = plot.left;
  let cdfFrame = 0;
  let cdfEntryTimer = 0;
  let cdfFadeTimer = 0;
  let cdfState = "hidden";

  function setCdfX(value) {
    cdfX = Math.max(plot.left, Math.min(plot.right, value));
    band.setAttribute("width", Math.max(0, cdfX - plot.left));
    crosshair.setAttribute("x1", cdfX);
    crosshair.setAttribute("x2", cdfX);
  }

  function animateCdfX(duration, target, done) {
    if (cdfFrame) cancelAnimationFrame(cdfFrame);
    const fromX = cdfX;
    const goal = typeof target === "function" ? target : () => target;
    let started = 0;
    const step = (now) => {
      if (!started) started = now;
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setCdfX(fromX + (goal() - fromX) * eased);
      if (progress < 1) {
        cdfFrame = requestAnimationFrame(step);
      } else {
        cdfFrame = 0;
        done?.();
      }
    };
    cdfFrame = requestAnimationFrame(step);
  }

  function showCdfGeometry(x) {
    cdfTargetX = x;
    if (reducedMotion.matches) {
      clearTimeout(cdfEntryTimer);
      clearTimeout(cdfFadeTimer);
      cdfEntryTimer = 0;
      cdfFadeTimer = 0;
      if (cdfFrame) cancelAnimationFrame(cdfFrame);
      cdfFrame = 0;
      setCdfX(x);
      band.classList.add("is-visible");
      crosshair.classList.add("is-visible");
      cdfState = "visible";
      return;
    }
    if (cdfState === "visible") {
      setCdfX(x);
      return;
    }
    if (cdfState === "hidden" || cdfState === "fading") {
      clearTimeout(cdfEntryTimer);
      clearTimeout(cdfFadeTimer);
      cdfEntryTimer = 0;
      cdfFadeTimer = 0;
      if (cdfFrame) cancelAnimationFrame(cdfFrame);
      cdfFrame = 0;
      setCdfX(plot.left);
      band.classList.add("is-visible");
      crosshair.classList.add("is-visible");
      cdfState = "entering";
      cdfEntryTimer = setTimeout(() => {
        cdfEntryTimer = 0;
        animateCdfX(220, () => cdfTargetX, () => { cdfState = "visible"; });
      }, 140);
      return;
    }
    if (cdfState === "leaving") {
      clearTimeout(cdfFadeTimer);
      cdfFadeTimer = 0;
      band.classList.add("is-visible");
      crosshair.classList.add("is-visible");
      cdfState = "entering";
      animateCdfX(200, () => cdfTargetX, () => { cdfState = "visible"; });
    }
  }

  function hideCdfGeometry() {
    clearTimeout(cdfEntryTimer);
    cdfEntryTimer = 0;
    if (reducedMotion.matches) {
      clearTimeout(cdfFadeTimer);
      cdfFadeTimer = 0;
      if (cdfFrame) cancelAnimationFrame(cdfFrame);
      cdfFrame = 0;
      setCdfX(plot.left);
      band.classList.remove("is-visible");
      crosshair.classList.remove("is-visible");
      cdfState = "hidden";
      return;
    }
    if (cdfState === "hidden" || cdfState === "fading" || cdfState === "leaving") return;
    const finish = () => {
      band.classList.remove("is-visible");
      crosshair.classList.remove("is-visible");
      cdfState = "fading";
      clearTimeout(cdfFadeTimer);
      cdfFadeTimer = setTimeout(() => {
        cdfFadeTimer = 0;
        cdfState = "hidden";
      }, 180);
    };
    if (cdfState === "entering" && cdfX <= plot.left) {
      if (cdfFrame) cancelAnimationFrame(cdfFrame);
      cdfFrame = 0;
      finish();
      return;
    }
    cdfState = "leaving";
    animateCdfX(200, plot.left, finish);
  }

  function showCDF(angle, y) {
    const degrees = Math.max(0, Math.min(plot.maxAngle, Math.round(angle)));
    const points = curves[0].points;
    const index = Math.round(degrees * (points.length - 1) / plot.maxAngle);
    const [x] = points[index];
    if (activeAngle !== degrees) {
      activeAngle = degrees;
      heading.textContent = `${degrees}° · cumulative share`;
      for (const curve of curves) {
        const share = 100 * (plot.bottom - curve.points[index][1]) / (plot.bottom - plot.top);
        curve.value.textContent = `${Math.min(100, Math.max(0, share)).toFixed(1)}%`;
      }
    }
    showCdfGeometry(x);
    placeTooltip(cdf, cdfTip, {x, y});
  }

  function hideCDF() {
    resetTooltipShift(cdfTip);
    cdfTip.classList.remove("is-visible");
    hideCdfGeometry();
  }

  function inspectCDF(event) {
    const point = toChartPoint(cdf, event);
    if (point.x < plot.left || point.x > plot.right || point.y < plot.top || point.y > plot.bottom) {
      hideCDF();
      return;
    }
    const proportion = (point.x - plot.left) / (plot.right - plot.left);
    showCDF(proportion * plot.maxAngle, point.y);
  }

  const samples = Array.from(scatter.querySelectorAll(".complexity-sequence"), (marker) => {
    const title = marker.querySelector("title");
    const [dataset, sequence, elevation, travel] = title.textContent.split(" · ");
    const [x, y] = marker.getAttribute("transform").slice(10, -1).trim().split(/\s+/).map(Number);
    title.remove();
    return {marker, dataset, sequence, elevation, travel, x, y};
  });
  const seqHeading = element("strong", "complexity-tooltip-heading");
  const seqElevation = element("div", "complexity-tooltip-metric");
  const seqTravel = element("div", "complexity-tooltip-metric");
  const seqContent = element("div", "complexity-tooltip-content");
  const seqStack = element("div", "complexity-tooltip-stack");
  seqContent.append(seqHeading, seqElevation, seqTravel);
  seqStack.append(seqContent);
  scatterTip.append(seqStack);
  let activeSample = -1;
  let sampleContentAnimation = null;
  let sampleGhost = null;

  function fillSample(index) {
    const {dataset, sequence, elevation, travel} = samples[index];
    seqHeading.textContent = `${dataset} · ${sequence}`;
    seqElevation.textContent = elevation;
    seqTravel.textContent = `${travel.replace(" at ", " of travel at ")}`;
  }

  function removeSampleGhost() {
    if (sampleGhost) {
      sampleGhost.remove();
      sampleGhost = null;
    }
  }

  function setSampleContent(index, animate) {
    const animateContent = animate && !reducedMotion.matches;
    if (animateContent && !sampleGhost) {
      const ghost = seqContent.cloneNode(true);
      ghost.classList.add("complexity-tooltip-content-ghost");
      ghost.setAttribute("aria-hidden", "true");
      seqStack.append(ghost);
      sampleGhost = ghost;
      ghost.animate(
        [
          {opacity: 1, transform: "translateY(0)"},
          {opacity: 0, transform: "translateY(-4px)"},
        ],
        {duration: 140, easing: "ease-out"},
      ).onfinish = () => {
        if (sampleGhost === ghost) {
          ghost.remove();
          sampleGhost = null;
        }
      };
    }
    fillSample(index);
    if (animateContent) {
      sampleContentAnimation?.cancel();
      sampleContentAnimation = seqContent.animate(
        [
          {opacity: .2, transform: "translateY(4px)"},
          {opacity: 1, transform: "translateY(0)"},
        ],
        {duration: 180, easing: "cubic-bezier(.2,.7,.25,1)"},
      );
    } else {
      sampleContentAnimation?.cancel();
      sampleContentAnimation = null;
      removeSampleGhost();
    }
  }

  function showSample(index) {
    if (activeSample !== index) {
      const switching = activeSample !== -1 && scatterTip.classList.contains("is-visible");
      samples[activeSample]?.marker.classList.remove("is-inspected");
      activeSample = index;
      samples[index].marker.classList.add("is-inspected");
      setSampleContent(index, switching);
    }
    placeTooltip(scatter, scatterTip, samples[index]);
  }

  function hideSample() {
    samples[activeSample]?.marker.classList.remove("is-inspected");
    activeSample = -1;
    sampleContentAnimation?.cancel();
    sampleContentAnimation = null;
    removeSampleGhost();
    resetTooltipShift(scatterTip);
    scatterTip.classList.remove("is-visible");
  }

  function inspectScatter(event) {
    const point = toChartPoint(scatter, event);
    const rect = scatter.getBoundingClientRect();
    const scaleX = rect.width / scatter.viewBox.baseVal.width;
    const scaleY = rect.height / scatter.viewBox.baseVal.height;
    let nearest = -1;
    let distance = 12 ** 2;
    samples.forEach((sample, index) => {
      const gap = ((sample.x - point.x) * scaleX) ** 2 + ((sample.y - point.y) * scaleY) ** 2;
      if (gap <= distance) {
        nearest = index;
        distance = gap;
      }
    });
    if (nearest < 0) hideSample();
    else showSample(nearest);
  }

  function bindInspection(svg, tooltip, inspect, hide, move) {
    svg.setAttribute("tabindex", "0");
    svg.setAttribute("aria-describedby", tooltip.id);
    svg.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "touch") inspect(event);
    });
    svg.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "touch") hide();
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
      if (!svg.contains(event.target)) hide();
    });
  }

  bindInspection(cdf, cdfTip, inspectCDF, hideCDF, (step) => {
    showCDF(activeAngle < 0 ? 20 : activeAngle + step, 90);
  });
  bindInspection(scatter, scatterTip, inspectScatter, hideSample, (step) => {
    showSample(Math.max(0, Math.min(samples.length - 1, activeSample < 0 ? 0 : activeSample + step)));
  });

  const cards = [...document.querySelectorAll(".complexity-card")];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let openingObserver;

  function enableOpening() {
    if (!cards.length) return;
    openingObserver?.disconnect();
    openingObserver = undefined;
    for (const card of cards) card.classList.add("animate-ready");
    if (!("IntersectionObserver" in window)) {
      for (const card of cards) card.classList.add("animate");
      return;
    }
    openingObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        entry.target.classList.toggle("animate", entry.isIntersecting);
      }
    }, {threshold: .2});
    for (const card of cards) openingObserver.observe(card);
  }

  function disableOpening() {
    openingObserver?.disconnect();
    openingObserver = undefined;
    for (const card of cards) card.classList.remove("animate-ready", "animate");
  }

  if (reducedMotion.matches) disableOpening();
  else enableOpening();
  reducedMotion.addEventListener?.("change", () => {
    if (reducedMotion.matches) disableOpening();
    else enableOpening();
  });
})();
