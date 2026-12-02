"use strict";

/* =========================================================
   Mô-đun 2: Phòng thí nghiệm ảo 2D
   - Đọc hóa chất từ data/chemicals.json và phản ứng từ data/reactions.json.
   - Vẽ cốc phản ứng, dung dịch, kết tủa, bong bóng khí và
     hiệu ứng tỏa nhiệt bằng HTML5 Canvas.
   ========================================================= */

const LAB_CANVAS_WIDTH = 720;
const LAB_CANVAS_HEIGHT = 420;

// Vị trí cốc phản ứng và vùng chứa dung dịch bên trong cốc.
const LAB_BEAKER = { left: 190, right: 530, top: 104, bottom: 344, radius: 22 };
const LAB_LIQUID = { left: 206, right: 514, top: 120, bottom: 330 };

// Bảng quy đổi từ tên màu trong dữ liệu sang màu vẽ trên Canvas.
// Thứ tự quan trọng: "xanh lam" phải đứng trước "xanh".
const LAB_COLOR_WORDS = [
  { keyword: "không màu", color: { r: 150, g: 209, b: 228 } },
  { keyword: "trắng", color: { r: 246, g: 250, b: 251 } },
  { keyword: "xanh lam", color: { r: 88, g: 154, b: 214 } },
  { keyword: "xanh lục", color: { r: 94, g: 176, b: 126 } },
  { keyword: "xanh", color: { r: 108, g: 186, b: 220 } },
  { keyword: "hồng", color: { r: 238, g: 145, b: 180 } },
  { keyword: "đỏ", color: { r: 213, g: 89, b: 79 } },
  { keyword: "vàng", color: { r: 232, g: 190, b: 78 } },
  { keyword: "nâu", color: { r: 152, g: 106, b: 72 } },
  { keyword: "đen", color: { r: 72, g: 78, b: 86 } },
  { keyword: "tím", color: { r: 152, g: 114, b: 190 } }
];

const LAB_DEFAULT_LIQUID = { r: 150, g: 209, b: 228 };
const LAB_FONT = '"Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif';

const LAB_NO_REACTION_MESSAGE =
  "Không có hiện tượng hóa học xảy ra (các chất chỉ trộn lẫn vật lý).";

// Toàn bộ trạng thái của Mô-đun 2 gom vào một object cho dễ theo dõi.
const virtualLab = {
  chemicals: [],
  reactions: [],
  chemicalsByFormula: {},
  selected: [],
  canvas: null,
  ctx: null,
  scene: null,
  rafId: 0,
  loopTimer: 0,
  lastFrameTime: 0,
  reducedMotion: false,
  shelfGrid: null,
  suggestionBox: null,
  selectionBox: null,
  loadStatus: null,
  reactButton: null,
  resetButton: null,
  messageBox: null,
  observationBox: null
};

/**
 * Tìm hóa chất theo mã nội bộ (ví dụ "CH03").
 *
 * @param {string} code
 * @returns {Object|null}
 */
function labFindChemical(code) {
  for (let index = 0; index < virtualLab.chemicals.length; index += 1) {
    if (virtualLab.chemicals[index].code === code) {
      return virtualLab.chemicals[index];
    }
  }

  return null;
}

/**
 * Đổi tên màu tiếng Việt trong dữ liệu thành màu RGB để vẽ.
 * Nếu không nhận ra tên màu thì dùng màu nước mặc định.
 *
 * @param {string} colorName
 * @returns {{r: number, g: number, b: number}}
 */
function labColorFromWord(colorName) {
  const text = String(colorName || "").toLowerCase();

  for (let index = 0; index < LAB_COLOR_WORDS.length; index += 1) {
    const entry = LAB_COLOR_WORDS[index];
    if (text.indexOf(entry.keyword) !== -1) {
      return { r: entry.color.r, g: entry.color.g, b: entry.color.b };
    }
  }

  return {
    r: LAB_DEFAULT_LIQUID.r,
    g: LAB_DEFAULT_LIQUID.g,
    b: LAB_DEFAULT_LIQUID.b
  };
}

/**
 * Tạo chuỗi CSS rgba từ màu RGB.
 *
 * @param {{r: number, g: number, b: number}} color
 * @param {number} alpha
 * @returns {string}
 */
function labColorCss(color, alpha) {
  const red = Math.round(color.r);
  const green = Math.round(color.g);
  const blue = Math.round(color.b);
  return "rgba(" + red + ", " + green + ", " + blue + ", " + alpha + ")";
}

/**
 * Làm sáng (amount > 0) hoặc làm tối (amount < 0) một màu.
 *
 * @param {{r: number, g: number, b: number}} color
 * @param {number} amount - Khoảng -1 đến 1.
 * @returns {{r: number, g: number, b: number}}
 */
function labAdjustColor(color, amount) {
  let red = color.r;
  let green = color.g;
  let blue = color.b;

  if (amount >= 0) {
    red = red + (255 - red) * amount;
    green = green + (255 - green) * amount;
    blue = blue + (255 - blue) * amount;
  } else {
    red = red * (1 + amount);
    green = green * (1 + amount);
    blue = blue * (1 + amount);
  }

  return { r: red, g: green, b: blue };
}

/**
 * Nội suy màu từ màu hiện tại sang màu đích.
 *
 * @param {{r: number, g: number, b: number}} current
 * @param {{r: number, g: number, b: number}} target
 * @param {number} amount - 0 đến 1.
 * @returns {{r: number, g: number, b: number}}
 */
function labLerpColor(current, target, amount) {
  const ratio = Math.max(0, Math.min(1, amount));
  return {
    r: current.r + (target.r - current.r) * ratio,
    g: current.g + (target.g - current.g) * ratio,
    b: current.b + (target.b - current.b) * ratio
  };
}

/**
 * Trộn nhiều màu với trọng số bằng nhau (dùng cho "trộn lẫn vật lý").
 *
 * @param {Object[]} colors
 * @returns {{r: number, g: number, b: number}}
 */
function labBlendColors(colors) {
  if (colors.length === 0) {
    return {
      r: LAB_DEFAULT_LIQUID.r,
      g: LAB_DEFAULT_LIQUID.g,
      b: LAB_DEFAULT_LIQUID.b
    };
  }

  let red = 0;
  let green = 0;
  let blue = 0;

  for (let index = 0; index < colors.length; index += 1) {
    red += colors[index].r;
    green += colors[index].g;
    blue += colors[index].b;
  }

  return {
    r: red / colors.length,
    g: green / colors.length,
    b: blue / colors.length
  };
}

/**
 * Tiến dần một giá trị số về đích với tốc độ cố định.
 *
 * @param {number} current
 * @param {number} target
 * @param {number} step
 * @returns {number}
 */
function labApproach(current, target, step) {
  if (current < target) {
    return Math.min(current + step, target);
  }

  return Math.max(current - step, target);
}

/**
 * Chặn ký tự HTML để dữ liệu nhập từ file JSON không phá giao diện.
 *
 * @param {string} text
 * @returns {string}
 */
function labEscapeText(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Chuyển công thức ASCII thành HTML có chỉ số dưới.
 * Ví dụ: "Ca(OH)2" -> "Ca(OH)<sub>2</sub>".
 *
 * @param {string} formula
 * @returns {string}
 */
function labFormatFormula(formula) {
  const safe = labEscapeText(formula);
  return safe.replace(/([A-Za-z)])(\d+)/g, "$1<sub>$2</sub>");
}

/**
 * Tách phương trình thành hai vế theo dấu mũi tên.
 *
 * @param {string} equationText
 * @returns {{leftText: string, rightText: string}}
 */
function labSplitEquation(equationText) {
  const parts = String(equationText).split(/\s*(?:->|=>|→|=)\s*/);
  if (parts.length < 2) {
    return { leftText: parts[0] || "", rightText: "" };
  }

  return { leftText: parts[0], rightText: parts[1] };
}

/**
 * Tách một vế thành danh sách công thức, bỏ hệ số ở đầu mỗi chất.
 * Ví dụ: "2H2 + O2" -> ["H2", "O2"].
 *
 * @param {string} sideText
 * @returns {string[]}
 */
function labListFormulas(sideText) {
  const terms = String(sideText).split("+");
  const formulas = [];

  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index].trim();
    if (term === "") {
      continue;
    }

    const match = term.match(/^(\d+)\s*(.+)$/);
    formulas.push(match === null ? term : match[2].trim());
  }

  return formulas;
}

/**
 * Tạo chuỗi HTML cho một vế, giữ hệ số nếu có.
 *
 * @param {string} sideText
 * @returns {string}
 */
function labFormatSide(sideText) {
  const terms = String(sideText).split("+");
  const pieces = [];

  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index].trim();
    if (term === "") {
      continue;
    }

    const match = term.match(/^(\d+)\s*(.+)$/);
    if (match === null) {
      pieces.push(labFormatFormula(term));
    } else {
      pieces.push(match[1] + labFormatFormula(match[2].trim()));
    }
  }

  return pieces.join(" + ");
}

/**
 * Định dạng cả phương trình với chỉ số dưới và mũi tên.
 *
 * @param {string} equationText
 * @returns {string}
 */
function labFormatEquation(equationText) {
  const sides = labSplitEquation(equationText);
  return labFormatSide(sides.leftText) + " → " + labFormatSide(sides.rightText);
}

/**
 * Chuẩn bị danh sách phản ứng: tách sẵn chất tham gia và sản phẩm.
 * Nhờ vậy lúc bấm nút không phải phân tích lại chuỗi.
 *
 * @param {Object[]} reactions
 * @returns {Object[]}
 */
function labPrepareReactions(reactions) {
  const prepared = [];

  for (let index = 0; index < reactions.length; index += 1) {
    const reaction = reactions[index];
    if (!reaction || typeof reaction.equation !== "string") {
      continue;
    }

    const sides = labSplitEquation(reaction.equation);
    prepared.push({
      id: reaction.id || "rx-" + (index + 1),
      equation: reaction.equation,
      condition: reaction.condition || "",
      phenomenon: reaction.phenomenon || "",
      reactants: labListFormulas(sides.leftText),
      products: labListFormulas(sides.rightText)
    });
  }

  return prepared;
}

/**
 * Tìm phản ứng khớp chính xác với hai hóa chất đang chọn.
 * So sánh danh sách chất tham gia đã sắp xếp nên không phụ thuộc thứ tự chọn.
 *
 * @param {Object[]} selected - Hai hóa chất đang chọn.
 * @returns {Object|null}
 */
function labFindReaction(selected) {
  const selectedFormulas = [];
  for (let index = 0; index < selected.length; index += 1) {
    selectedFormulas.push(selected[index].formula);
  }
  selectedFormulas.sort();

  for (let index = 0; index < virtualLab.reactions.length; index += 1) {
    const reaction = virtualLab.reactions[index];
    if (reaction.reactants.length !== selectedFormulas.length) {
      continue;
    }

    const reactants = reaction.reactants.slice().sort();
    let isSame = true;

    for (let item = 0; item < reactants.length; item += 1) {
      if (reactants[item] !== selectedFormulas[item]) {
        isSame = false;
        break;
      }
    }

    if (isSame) {
      return reaction;
    }
  }

  return null;
}

/**
 * Lấy thông tin hóa chất theo công thức; nếu file JSON chưa có thì tạo tạm.
 *
 * @param {string} formula
 * @returns {Object}
 */
function labGetChemicalInfo(formula) {
  if (virtualLab.chemicalsByFormula[formula]) {
    return virtualLab.chemicalsByFormula[formula];
  }

  return {
    code: formula,
    formula: formula,
    name: formula,
    state: "chưa rõ",
    color: "không màu"
  };
}

/**
 * Tìm chất đầu tiên có trạng thái cho trước (khí, rắn, lỏng, dung dịch).
 *
 * @param {Object[]} chemicals
 * @param {string} state
 * @returns {Object|null}
 */
function labFirstByState(chemicals, state) {
  for (let index = 0; index < chemicals.length; index += 1) {
    if (chemicals[index].state === state) {
      return chemicals[index];
    }
  }

  return null;
}

/**
 * Tìm sản phẩm có màu rõ ràng (bỏ qua "không màu" và "trắng").
 * Dùng để tô màu dung dịch khi có chất mới tạo thành.
 *
 * @param {Object[]} products
 * @returns {Object|null}
 */
function labFirstColoredProduct(products) {
  for (let index = 0; index < products.length; index += 1) {
    const color = String(products[index].color || "").toLowerCase();
    if (color !== "" && color !== "không màu" && color !== "trắng") {
      return products[index];
    }
  }

  return null;
}

/**
 * Kiểm tra trong danh sách có chất lỏng hoặc dung dịch hay không.
 *
 * @param {Object[]} chemicals
 * @returns {boolean}
 */
function labHasLiquidChemicals(chemicals) {
  for (let index = 0; index < chemicals.length; index += 1) {
    const state = chemicals[index].state;
    if (state === "lỏng" || state === "dung dịch") {
      return true;
    }
  }

  return false;
}

/**
 * Lấy thông tin của một danh sách công thức.
 *
 * @param {string[]} formulas
 * @returns {Object[]}
 */
function labCollectChemicals(formulas) {
  const chemicals = [];

  for (let index = 0; index < formulas.length; index += 1) {
    chemicals.push(labGetChemicalInfo(formulas[index]));
  }

  return chemicals;
}

/**
 * Phân tích một phản ứng để biết cần vẽ hiệu ứng gì.
 * Kết tủa = sản phẩm rắn; bong bóng = có khí tham gia hoặc khí sản phẩm;
 * tỏa nhiệt = hiện tượng trong dữ liệu nhắc đến "tỏa nhiệt".
 *
 * @param {Object} reaction - Phản ứng đã chuẩn bị bởi labPrepareReactions().
 * @returns {Object}
 */
function labAnalyzeReaction(reaction) {
  const reactants = labCollectChemicals(reaction.reactants);
  const products = labCollectChemicals(reaction.products);

  const gasProduct = labFirstByState(products, "khí");
  const gasReactant = labFirstByState(reactants, "khí");
  const solidProduct = labFirstByState(products, "rắn");
  const coloredProduct = labFirstColoredProduct(products);
  const effectText = reaction.phenomenon + " " + reaction.condition;
  const heat = /tỏa nhiệt|nóng|cháy|phát sáng|đun/i.test(effectText);

  const effect = {
    reaction: reaction,
    reactants: reactants,
    products: products,
    gasProduct: gasProduct,
    gasReactant: gasReactant,
    bubbles: Boolean(gasProduct || gasReactant),
    heat: heat,
    hasLiquid: labHasLiquidChemicals(reactants),
    liquidColor: coloredProduct
      ? labColorFromWord(coloredProduct.color)
      : { r: LAB_DEFAULT_LIQUID.r, g: LAB_DEFAULT_LIQUID.g, b: LAB_DEFAULT_LIQUID.b },
    liquidColorChanged: Boolean(coloredProduct),
    cloudiness: solidProduct ? 0.5 : 0,
    precipitate: solidProduct
      ? { info: solidProduct, color: labColorFromWord(solidProduct.color) }
      : null,
    equationHtml: labFormatEquation(reaction.equation),
    chips: [],
    natureText: ""
  };

  effect.chips = labBuildEffectChips(effect);
  effect.natureText = labBuildNatureText(effect);
  return effect;
}

/**
 * Tạo nhãn ngắn cho các hiệu ứng để hiển thị thành từng chip.
 *
 * @param {Object} effect
 * @returns {{label: string, tone: string}[]}
 */
function labBuildEffectChips(effect) {
  const chips = [];

  if (effect.precipitate) {
    chips.push({
      label: "Kết tủa màu " + effect.precipitate.info.color,
      tone: "is-precipitate"
    });
  }
  if (effect.bubbles) {
    chips.push({ label: "Bong bóng khí", tone: "is-gas" });
  }
  if (effect.heat) {
    chips.push({ label: "Tỏa nhiệt", tone: "is-heat" });
  }
  if (effect.liquidColorChanged) {
    chips.push({ label: "Đổi màu dung dịch", tone: "is-color" });
  }

  return chips;
}

/**
 * Viết một đoạn giải thích ngắn về bản chất hóa học của phản ứng,
 * dựa trên sản phẩm và hiện tượng đã có trong dữ liệu.
 *
 * @param {Object} effect
 * @returns {string}
 */
function labBuildNatureText(effect) {
  const sentences = [];

  if (effect.precipitate) {
    sentences.push(
      "Sản phẩm rắn " + effect.precipitate.info.formula +
      " tách khỏi dung dịch và lắng dần xuống đáy cốc."
    );
  }
  if (effect.gasProduct) {
    sentences.push(
      "Khí " + effect.gasProduct.formula +
      " sinh ra rồi thoát lên khỏi dung dịch thành các bong bóng."
    );
  } else if (effect.gasReactant) {
    sentences.push(
      "Khí " + effect.gasReactant.formula +
      " được sục vào dung dịch nên thấy các bong bóng đi lên."
    );
  }
  if (effect.heat) {
    sentences.push("Phản ứng tỏa nhiệt nên cốc dung dịch ấm lên.");
  }
  if (effect.liquidColorChanged) {
    sentences.push("Màu dung dịch thay đổi do chất mới được tạo thành.");
  }

  sentences.push("Đây là phản ứng hóa học vì đã sinh ra chất mới.");
  return sentences.join(" ");
}

/**
 * Hiển thị khung "Quan sát hiện tượng & Bản chất hóa học".
 *
 * @param {Object} effect
 */
function labRenderObservation(effect) {
  const box = virtualLab.observationBox;
  if (!box) {
    return;
  }

  const chips = [];
  for (let index = 0; index < effect.chips.length; index += 1) {
    const chip = effect.chips[index];
    chips.push(
      '<span class="lab-effect-chip ' + chip.tone + '">' + chip.label + "</span>"
    );
  }

  let html = "";
  html += '<div class="lab-status lab-status-reaction">Có phản ứng hóa học</div>';
  html += '<div class="lab-equation">' + effect.equationHtml + "</div>";
  if (chips.length > 0) {
    html += '<div class="lab-chips-row">' + chips.join("") + "</div>";
  }
  html += "<h4>Hiện tượng quan sát</h4>";
  html += "<p>" + labEscapeText(effect.reaction.phenomenon) + "</p>";
  html += "<h4>Bản chất hóa học</h4>";
  html += "<p>" + labEscapeText(effect.natureText) + "</p>";
  if (effect.reaction.condition) {
    html +=
      '<p class="lab-condition"><strong>Điều kiện:</strong> ' +
      labEscapeText(effect.reaction.condition) +
      "</p>";
  }

  box.innerHTML = html;
}

/**
 * Hiển thị thông báo khi hai chất không có phản ứng trong dữ liệu.
 *
 * @param {Object[]} selected
 */
function labRenderNoReaction(selected) {
  const box = virtualLab.observationBox;
  if (!box) {
    return;
  }

  const names = [];
  for (let index = 0; index < selected.length; index += 1) {
    names.push(labFormatFormula(selected[index].formula));
  }

  box.innerHTML =
    '<div class="lab-status lab-status-neutral">Không có phản ứng hóa học</div>' +
    '<p class="lab-no-reaction">' + LAB_NO_REACTION_MESSAGE + "</p>" +
    "<h4>Vì sao?</h4>" +
    "<p>Trong dữ liệu hiện có chưa có phản ứng giữa " + names.join(" và ") +
    ". Hai chất chỉ trộn lẫn, không sinh ra chất mới nên không có hiện tượng hóa học.</p>";
}

/**
 * Đưa khung quan sát về trạng thái ban đầu.
 */
function labRenderObservationEmpty() {
  const box = virtualLab.observationBox;
  if (!box) {
    return;
  }

  box.innerHTML =
    '<div class="lab-empty">' +
      "<p>Chưa tiến hành phản ứng</p>" +
      '<p class="muted">Chọn hai hóa chất ở giá đựng rồi bấm “Tiến hành phản ứng” ' +
      "để xem hiện tượng và phương trình hóa học.</p>" +
    "</div>";
}

/**
 * Hiện thông báo ngay dưới nút thao tác.
 *
 * @param {string} message
 * @param {string} tone - "info" hoặc "error".
 */
function labShowMessage(message, tone) {
  const box = virtualLab.messageBox;
  if (!box) {
    return;
  }

  box.textContent = message;
  box.className = tone === "info" ? "form-message is-info" : "form-message is-error";
  box.hidden = false;
}

/**
 * Ẩn thông báo dưới nút thao tác.
 */
function labClearMessage() {
  const box = virtualLab.messageBox;
  if (!box) {
    return;
  }

  box.textContent = "";
  box.hidden = true;
}

/**
 * Cập nhật mô tả cho trình đọc màn hình khi cảnh Canvas thay đổi.
 *
 * @param {string} description
 */
function labSetCanvasDescription(description) {
  if (!virtualLab.canvas) {
    return;
  }

  virtualLab.canvas.setAttribute("aria-label", description);
}

/**
 * Tạo cảnh Canvas trống: cốc rỗng, chưa có dung dịch.
 *
 * @returns {Object}
 */
function labCreateScene() {
  return {
    label: "Cốc phản ứng",
    time: 0,
    duration: 7,
    running: false,
    level: 0,
    targetLevel: 0,
    color: {
      r: LAB_DEFAULT_LIQUID.r,
      g: LAB_DEFAULT_LIQUID.g,
      b: LAB_DEFAULT_LIQUID.b
    },
    targetColor: {
      r: LAB_DEFAULT_LIQUID.r,
      g: LAB_DEFAULT_LIQUID.g,
      b: LAB_DEFAULT_LIQUID.b
    },
    cloudiness: 0,
    targetCloudiness: 0,
    sediment: 0,
    targetSediment: 0,
    sedimentColor: { r: 246, g: 250, b: 251 },
    heat: 0,
    targetHeat: 0,
    bubbleRate: 0,
    bubbleUntil: 0,
    bubbleTimer: 0,
    grainRate: 0,
    grainUntil: 0,
    grainTimer: 0,
    grainColor: { r: 246, g: 250, b: 251 },
    bubbles: [],
    grains: [],
    drops: [],
    pourSegments: []
  };
}

/**
 * Lấy nhãn của cốc phản ứng theo các chất đang chọn.
 *
 * @returns {string}
 */
function labSelectedLabel() {
  if (virtualLab.selected.length === 0) {
    return "Cốc phản ứng";
  }

  const formulas = [];
  for (let index = 0; index < virtualLab.selected.length; index += 1) {
    formulas.push(virtualLab.selected[index].formula);
  }

  return formulas.join(" + ");
}

/**
 * Dừng vòng lặp vẽ hình đang chạy.
 */
function labStopAnimation() {
  if (virtualLab.rafId !== 0) {
    cancelAnimationFrame(virtualLab.rafId);
    virtualLab.rafId = 0;
  }

  if (virtualLab.loopTimer !== 0) {
    window.clearInterval(virtualLab.loopTimer);
    virtualLab.loopTimer = 0;
  }

  virtualLab.lastFrameTime = 0;
}

/**
 * Bắt đầu một cảnh mới với cấu hình hiệu ứng cho trước.
 *
 * @param {Object} config
 */
function labPlayScene(config) {
  labStopAnimation();

  const scene = labCreateScene();
  scene.label = config.label;
  scene.targetLevel = config.level;
  scene.targetColor = config.liquidColor;
  scene.targetCloudiness = config.cloudiness || 0;
  scene.targetSediment = config.sediment || 0;
  scene.sedimentColor = config.sedimentColor || scene.sedimentColor;
  scene.targetHeat = config.heat ? 1 : 0;
  scene.grainColor = config.grainColor || scene.grainColor;
  scene.pourSegments = config.pourSegments || [];

  if (config.bubbles) {
    scene.bubbleRate = 16;
    scene.bubbleUntil = 5.2;
  }
  if (config.grains) {
    scene.grainRate = 18;
    scene.grainUntil = 3.6;
  }

  virtualLab.scene = scene;

  if (virtualLab.reducedMotion) {
    scene.level = scene.targetLevel;
    scene.color = { r: scene.targetColor.r, g: scene.targetColor.g, b: scene.targetColor.b };
    scene.cloudiness = scene.targetCloudiness;
    scene.sediment = scene.targetSediment;
    scene.heat = scene.targetHeat;
    scene.time = scene.duration;
    labDrawScene();
    return;
  }

  scene.running = true;
  virtualLab.rafId = requestAnimationFrame(labTick);
  virtualLab.loopTimer = window.setInterval(labWatchdog, 50);
}

/**
 * Một bước cập nhật + vẽ hoạt cảnh.
 *
 * @param {number} timestamp - Thời điểm hiện tại (mili giây).
 */
function labStep(timestamp) {
  const scene = virtualLab.scene;
  if (!scene || !scene.running) {
    return;
  }

  if (virtualLab.lastFrameTime === 0) {
    virtualLab.lastFrameTime = timestamp;
  }

  let delta = (timestamp - virtualLab.lastFrameTime) / 1000;
  virtualLab.lastFrameTime = timestamp;

  if (delta < 0) {
    delta = 0;
  }

  // Giới hạn bước thời gian để hoạt cảnh không nhảy khi tab bị ẩn.
  if (delta > 0.06) {
    delta = 0.06;
  }

  labUpdateScene(scene, delta);
  labDrawScene();
}

/**
 * Một khung hình của hoạt cảnh: cập nhật trạng thái rồi vẽ.
 *
 * @param {number} timestamp - Thời điểm do requestAnimationFrame cung cấp.
 */
function labTick(timestamp) {
  const scene = virtualLab.scene;
  labStep(timestamp);

  if (scene && scene.running) {
    virtualLab.rafId = requestAnimationFrame(labTick);
  } else {
    labStopAnimation();
  }
}

/**
 * Đồng hồ dự phòng: trình duyệt có thể tạm dừng requestAnimationFrame
 * (tab bị ẩn hoặc tiết kiệm pin), nên cứ 50ms kiểm tra và tự vẽ tiếp.
 */
function labWatchdog() {
  const scene = virtualLab.scene;
  if (!scene || !scene.running) {
    labStopAnimation();
    return;
  }

  const now = performance.now();
  if (now - virtualLab.lastFrameTime < 120) {
    return;
  }

  labStep(now);

  if (!scene.running) {
    labStopAnimation();
  }
}

/**
 * Cập nhật mực chất lỏng, màu, kết tủa, bong bóng và hạt rắn.
 *
 * @param {Object} scene
 * @param {number} delta - Số giây trôi qua từ khung hình trước.
 */
function labUpdateScene(scene, delta) {
  scene.time += delta;
  scene.level = labApproach(scene.level, scene.targetLevel, delta * 0.85);
  scene.color = labLerpColor(scene.color, scene.targetColor, delta * 1.8);
  scene.cloudiness = labApproach(scene.cloudiness, scene.targetCloudiness, delta * 1.4);
  scene.heat = labApproach(scene.heat, scene.targetHeat, delta * 1.2);

  if (scene.time > 0.9) {
    scene.sediment = labApproach(scene.sediment, scene.targetSediment, delta * 0.25);
  }

  labSpawnDrops(scene, delta);
  labSpawnBubbles(scene, delta);
  labSpawnGrains(scene, delta);
  labUpdateDrops(scene, delta);
  labUpdateBubbles(scene, delta);
  labUpdateGrains(scene, delta);

  const isFinished =
    scene.time > scene.duration &&
    scene.drops.length === 0 &&
    scene.bubbles.length === 0 &&
    scene.grains.length === 0;

  if (isFinished) {
    scene.running = false;
  }
}

/**
 * Nhỏ từng giọt hóa chất từ trên miệng cốc xuống.
 * Mỗi chất có một khoảng thời gian riêng trong pourSegments.
 *
 * @param {Object} scene
 * @param {number} delta
 */
function labSpawnDrops(scene, delta) {
  const centerX = LAB_CANVAS_WIDTH / 2;

  for (let index = 0; index < scene.pourSegments.length; index += 1) {
    const segment = scene.pourSegments[index];
    if (scene.time < segment.start || scene.time > segment.end) {
      continue;
    }

    segment.timer -= delta;
    while (segment.timer <= 0) {
      scene.drops.push({
        x: centerX + segment.offset + (Math.random() - 0.5) * 14,
        y: 66,
        speed: 120 + Math.random() * 50,
        radius: 2 + Math.random() * 2,
        color: segment.color
      });
      segment.timer += 0.05;
    }
  }
}

/**
 * Tạo bong bóng khí trong lòng dung dịch.
 *
 * @param {Object} scene
 * @param {number} delta
 */
function labSpawnBubbles(scene, delta) {
  if (scene.bubbleRate === 0 || scene.time < 0.9 || scene.time > scene.bubbleUntil) {
    return;
  }

  scene.bubbleTimer -= delta;
  while (scene.bubbleTimer <= 0) {
    const width = LAB_LIQUID.right - LAB_LIQUID.left - 28;
    const startX = LAB_LIQUID.left + 14 + Math.random() * width;

    scene.bubbles.push({
      x: startX,
      baseX: startX,
      y: LAB_LIQUID.bottom - 8 - Math.random() * 26,
      speed: 34 + Math.random() * 40,
      radius: 2.2 + Math.random() * 3.4,
      phase: Math.random() * Math.PI * 2
    });
    scene.bubbleTimer += 1 / scene.bubbleRate;
  }
}

/**
 * Tạo các hạt rắn (kết tủa hoặc bột không tan) rơi trong cốc.
 *
 * @param {Object} scene
 * @param {number} delta
 */
function labSpawnGrains(scene, delta) {
  if (scene.grainRate === 0 || scene.time < 0.8 || scene.time > scene.grainUntil) {
    return;
  }

  scene.grainTimer -= delta;
  while (scene.grainTimer <= 0) {
    const width = LAB_LIQUID.right - LAB_LIQUID.left - 24;

    scene.grains.push({
      x: LAB_LIQUID.left + 12 + Math.random() * width,
      y: 142 + Math.random() * 26,
      speed: 26 + Math.random() * 30,
      drift: (Math.random() - 0.5) * 12,
      radius: 1.8 + Math.random() * 2.4
    });
    scene.grainTimer += 1 / scene.grainRate;
  }
}

/**
 * Cập nhật các giọt hóa chất đang rơi.
 *
 * @param {Object} scene
 * @param {number} delta
 */
function labUpdateDrops(scene, delta) {
  const surface = labLiquidTop(scene);

  for (let index = scene.drops.length - 1; index >= 0; index -= 1) {
    const drop = scene.drops[index];
    drop.y += drop.speed * delta;

    if (drop.y >= surface) {
      scene.drops.splice(index, 1);
    }
  }
}

/**
 * Cập nhật bong bóng: đi lên, lắc nhẹ rồi vỡ ở mặt thoáng.
 *
 * @param {Object} scene
 * @param {number} delta
 */
function labUpdateBubbles(scene, delta) {
  const surface = labLiquidTop(scene);

  for (let index = scene.bubbles.length - 1; index >= 0; index -= 1) {
    const bubble = scene.bubbles[index];
    bubble.y -= bubble.speed * delta;
    bubble.x = bubble.baseX + Math.sin(scene.time * 6 + bubble.phase) * 4;

    if (bubble.y - bubble.radius <= surface) {
      scene.bubbles.splice(index, 1);
    }
  }
}

/**
 * Cập nhật hạt rắn: rơi xuống và dừng lại trên lớp kết tủa.
 *
 * @param {Object} scene
 * @param {number} delta
 */
function labUpdateGrains(scene, delta) {
  const floor = LAB_LIQUID.bottom - scene.sediment * 52 - 2;

  for (let index = scene.grains.length - 1; index >= 0; index -= 1) {
    const grain = scene.grains[index];
    grain.y += grain.speed * delta;
    grain.x += grain.drift * delta;

    if (grain.y >= floor) {
      scene.grains.splice(index, 1);
    }
  }
}

/**
 * Tính vị trí mặt thoáng của dung dịch theo mực chất lỏng hiện tại.
 *
 * @param {Object} scene
 * @returns {number}
 */
function labLiquidTop(scene) {
  const innerHeight = LAB_LIQUID.bottom - LAB_LIQUID.top;
  return LAB_LIQUID.bottom - scene.level * innerHeight;
}

/**
 * Vẽ đường bao thành cốc (bo tròn bốn góc).
 *
 * @param {CanvasRenderingContext2D} ctx
 */
function labTraceBeaker(ctx) {
  const left = LAB_BEAKER.left;
  const right = LAB_BEAKER.right;
  const top = LAB_BEAKER.top;
  const bottom = LAB_BEAKER.bottom;
  const radius = LAB_BEAKER.radius;

  ctx.beginPath();
  ctx.moveTo(left + radius, top);
  ctx.lineTo(right - radius, top);
  ctx.quadraticCurveTo(right, top, right, top + radius);
  ctx.lineTo(right, bottom - radius);
  ctx.quadraticCurveTo(right, bottom, right - radius, bottom);
  ctx.lineTo(left + radius, bottom);
  ctx.quadraticCurveTo(left, bottom, left, bottom - radius);
  ctx.lineTo(left, top + radius);
  ctx.quadraticCurveTo(left, top, left + radius, top);
  ctx.closePath();
}

/**
 * Vẽ đường bao bên trong cốc để cắt phần dung dịch cho gọn.
 *
 * @param {CanvasRenderingContext2D} ctx
 */
function labTraceLiquidArea(ctx) {
  const left = LAB_LIQUID.left;
  const right = LAB_LIQUID.right;
  const top = LAB_LIQUID.top;
  const bottom = LAB_LIQUID.bottom;
  const radius = 12;

  ctx.beginPath();
  ctx.moveTo(left + radius, top);
  ctx.lineTo(right - radius, top);
  ctx.quadraticCurveTo(right, top, right, top + radius);
  ctx.lineTo(right, bottom - radius);
  ctx.quadraticCurveTo(right, bottom, right - radius, bottom);
  ctx.lineTo(left + radius, bottom);
  ctx.quadraticCurveTo(left, bottom, left, bottom - radius);
  ctx.lineTo(left, top + radius);
  ctx.quadraticCurveTo(left, top, left + radius, top);
  ctx.closePath();
}

/**
 * Vẽ nền phòng thí nghiệm: tường lát gạch và mặt bàn.
 *
 * @param {CanvasRenderingContext2D} ctx
 */
function labDrawBackground(ctx) {
  const wall = ctx.createLinearGradient(0, 0, 0, LAB_CANVAS_HEIGHT);
  wall.addColorStop(0, "#f8fcfe");
  wall.addColorStop(1, "#e4f2f8");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, LAB_CANVAS_WIDTH, LAB_CANVAS_HEIGHT);

  ctx.strokeStyle = "rgba(154, 193, 210, 0.22)";
  ctx.lineWidth = 1;

  for (let x = 0; x <= LAB_CANVAS_WIDTH; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 352);
    ctx.stroke();
  }
  for (let y = 40; y < 352; y += 58) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LAB_CANVAS_WIDTH, y);
    ctx.stroke();
  }

  ctx.fillStyle = "#e4eef3";
  ctx.fillRect(0, 352, LAB_CANVAS_WIDTH, LAB_CANVAS_HEIGHT - 352);
  ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
  ctx.fillRect(0, 352, LAB_CANVAS_WIDTH, 6);
  ctx.strokeStyle = "#cbdfe9";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 352);
  ctx.lineTo(LAB_CANVAS_WIDTH, 352);
  ctx.stroke();
}

/**
 * Vẽ quầng sáng ấm phía sau cốc khi phản ứng tỏa nhiệt.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawHeatGlow(ctx, scene) {
  if (scene.heat <= 0.01) {
    return;
  }

  const glow = ctx.createRadialGradient(360, 310, 20, 360, 310, 210);
  glow.addColorStop(0, "rgba(240, 170, 90, " + scene.heat * 0.22 + ")");
  glow.addColorStop(1, "rgba(240, 170, 90, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(160, 130, 400, 300);
}

/**
 * Vẽ bóng đổ của cốc trên mặt bàn.
 *
 * @param {CanvasRenderingContext2D} ctx
 */
function labDrawShadow(ctx) {
  ctx.save();
  ctx.fillStyle = "rgba(23, 50, 74, 0.1)";
  ctx.beginPath();
  ctx.ellipse(360, 348, 168, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Vẽ dung dịch bên trong cốc, kèm lớp mây đục khi có kết tủa.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawLiquid(ctx, scene) {
  if (scene.level <= 0.005) {
    return;
  }

  const width = LAB_LIQUID.right - LAB_LIQUID.left;
  const top = labLiquidTop(scene);

  ctx.save();
  labTraceLiquidArea(ctx);
  ctx.clip();

  const gradient = ctx.createLinearGradient(0, top, 0, LAB_LIQUID.bottom);
  gradient.addColorStop(0, labColorCss(labAdjustColor(scene.color, 0.2), 0.92));
  gradient.addColorStop(1, labColorCss(labAdjustColor(scene.color, -0.08), 0.96));
  ctx.fillStyle = gradient;
  ctx.fillRect(LAB_LIQUID.left, top, width, LAB_LIQUID.bottom - top + 2);

  if (scene.cloudiness > 0.01) {
    ctx.fillStyle = "rgba(255, 255, 255, " + scene.cloudiness * 0.42 + ")";
    ctx.fillRect(LAB_LIQUID.left, top, width, LAB_LIQUID.bottom - top + 2);
  }

  ctx.fillStyle = labColorCss(labAdjustColor(scene.color, 0.24), 0.9);
  ctx.beginPath();
  ctx.ellipse(360, top, width / 2, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Vẽ lớp kết tủa lắng ở đáy cốc với mặt trên hơi gợn sóng.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawSediment(ctx, scene) {
  if (scene.sediment <= 0.01) {
    return;
  }

  const height = scene.sediment * 52;
  const topY = LAB_LIQUID.bottom - height;
  const width = LAB_LIQUID.right - LAB_LIQUID.left;

  ctx.save();
  labTraceLiquidArea(ctx);
  ctx.clip();

  ctx.fillStyle = labColorCss(scene.sedimentColor, 0.95);
  ctx.beginPath();
  ctx.moveTo(LAB_LIQUID.left, LAB_LIQUID.bottom);
  ctx.lineTo(LAB_LIQUID.left, topY + 6);

  for (let x = LAB_LIQUID.left; x <= LAB_LIQUID.right; x += 16) {
    const wave = Math.sin((x + scene.time * 30) * 0.06) * 3;
    ctx.lineTo(x, topY + wave);
  }

  ctx.lineTo(LAB_LIQUID.right, LAB_LIQUID.bottom);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(168, 194, 206, 0.55)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "rgba(150, 178, 193, 0.32)";
  for (let index = 0; index < 16; index += 1) {
    const x = LAB_LIQUID.left + 12 + (index * 37) % Math.max(1, width - 24);
    const y = topY + 8 + (index * 13) % Math.max(1, height - 10);
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Vẽ các hạt rắn đang rơi.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawGrains(ctx, scene) {
  if (scene.grains.length === 0) {
    return;
  }

  ctx.save();
  labTraceLiquidArea(ctx);
  ctx.clip();
  ctx.fillStyle = labColorCss(scene.grainColor, 0.92);

  for (let index = 0; index < scene.grains.length; index += 1) {
    const grain = scene.grains[index];
    ctx.beginPath();
    ctx.arc(grain.x, grain.y, grain.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Vẽ các bong bóng khí nổi lên trong dung dịch.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawBubbles(ctx, scene) {
  if (scene.bubbles.length === 0) {
    return;
  }

  ctx.save();
  labTraceLiquidArea(ctx);
  ctx.clip();

  for (let index = 0; index < scene.bubbles.length; index += 1) {
    const bubble = scene.bubbles[index];
    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(
      bubble.x - bubble.radius * 0.3,
      bubble.y - bubble.radius * 0.3,
      bubble.radius * 0.25,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Vẽ thành cốc thủy tinh, vạch chia và vệt sáng phía trước.
 *
 * @param {CanvasRenderingContext2D} ctx
 */
function labDrawGlass(ctx) {
  ctx.save();
  labTraceBeaker(ctx);
  ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
  ctx.fill();
  ctx.strokeStyle = "rgba(140, 175, 193, 0.95)";
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.strokeStyle = "#a8c3d2";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(LAB_BEAKER.left - 4, LAB_BEAKER.top);
  ctx.lineTo(LAB_BEAKER.right + 4, LAB_BEAKER.top);
  ctx.stroke();

  ctx.strokeStyle = "rgba(150, 185, 200, 0.7)";
  ctx.lineWidth = 2;
  for (let index = 1; index <= 4; index += 1) {
    const y = LAB_LIQUID.bottom - index * 30;
    ctx.beginPath();
    ctx.moveTo(LAB_LIQUID.left + 6, y);
    ctx.lineTo(LAB_LIQUID.left + 24, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(LAB_BEAKER.left + 16, LAB_BEAKER.top + 34);
  ctx.lineTo(LAB_BEAKER.left + 16, LAB_BEAKER.bottom - 34);
  ctx.stroke();
  ctx.restore();
}

/**
 * Vẽ các giọt hóa chất đang nhỏ xuống.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawDrops(ctx, scene) {
  if (scene.drops.length === 0) {
    return;
  }

  for (let index = 0; index < scene.drops.length; index += 1) {
    const drop = scene.drops[index];
    ctx.beginPath();
    ctx.fillStyle = labColorCss(drop.color, 0.9);
    ctx.ellipse(drop.x, drop.y, drop.radius, drop.radius * 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Vẽ các đường sóng nhiệt uốn lượn phía trên cốc.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawHeatWaves(ctx, scene) {
  if (scene.heat <= 0.01) {
    return;
  }

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 3;

  for (let line = 0; line < 3; line += 1) {
    const x = 300 + line * 60;
    ctx.beginPath();

    for (let y = 0; y <= 70; y += 6) {
      const wave = Math.sin(y * 0.12 + scene.time * 3 + line) * 6;
      const pointY = LAB_BEAKER.top - 22 - y;
      if (y === 0) {
        ctx.moveTo(x + wave, pointY);
      } else {
        ctx.lineTo(x + wave, pointY);
      }
    }

    ctx.strokeStyle = "rgba(224, 150, 70, " + scene.heat * 0.55 + ")";
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Ghi nhãn tên cốc phản ứng ở cuối khung hình.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} scene
 */
function labDrawLabel(ctx, scene) {
  // Trên màn hình hẹp, chữ trong Canvas bị thu nhỏ theo tỉ lệ nên phải vẽ lớn hơn.
  const cssWidth = virtualLab.canvas ? virtualLab.canvas.clientWidth : LAB_CANVAS_WIDTH;
  const fontSize = cssWidth > 0 && cssWidth < 520 ? 24 : 17;

  ctx.save();
  ctx.fillStyle = "rgba(23, 50, 74, 0.72)";
  ctx.font = "600 " + fontSize + "px " + LAB_FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(scene.label, 360, 384);
  ctx.restore();
}

/**
 * Vẽ toàn bộ cảnh theo thứ tự từ sau ra trước.
 */
function labDrawScene() {
  const ctx = virtualLab.ctx;
  const scene = virtualLab.scene;
  if (!ctx || !scene) {
    return;
  }

  ctx.clearRect(0, 0, LAB_CANVAS_WIDTH, LAB_CANVAS_HEIGHT);
  labDrawBackground(ctx);
  labDrawHeatGlow(ctx, scene);
  labDrawShadow(ctx);
  labDrawLiquid(ctx, scene);
  labDrawSediment(ctx, scene);
  labDrawGrains(ctx, scene);
  labDrawBubbles(ctx, scene);
  labDrawGlass(ctx);
  labDrawDrops(ctx, scene);
  labDrawHeatWaves(ctx, scene);
  labDrawLabel(ctx, scene);
}

/**
 * Cập nhật kích thước Canvas theo chiều rộng thực tế và tỉ lệ màn hình.
 * Canvas ẩn (tab chưa mở) có chiều rộng 0 nên tạm bỏ qua.
 */
function labResizeCanvas() {
  const canvas = virtualLab.canvas;
  if (!canvas) {
    return;
  }

  const cssWidth = canvas.clientWidth;
  if (cssWidth === 0) {
    return;
  }

  const cssHeight = cssWidth * (LAB_CANVAS_HEIGHT / LAB_CANVAS_WIDTH);
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssWidth * ratio);
  canvas.height = Math.round(cssHeight * ratio);

  const ctx = canvas.getContext("2d");
  ctx.setTransform(
    (ratio * cssWidth) / LAB_CANVAS_WIDTH,
    0,
    0,
    (ratio * cssHeight) / LAB_CANVAS_HEIGHT,
    0,
    0
  );

  virtualLab.ctx = ctx;
  labDrawScene();
}

/**
 * Chuẩn bị Canvas, cảnh ban đầu và tự căn lại khi đổi kích thước cửa sổ.
 */
function labSetupCanvas() {
  const canvas = document.getElementById("lab-canvas");
  if (!canvas) {
    return;
  }

  virtualLab.canvas = canvas;
  virtualLab.ctx = canvas.getContext("2d");
  virtualLab.scene = labCreateScene();
  virtualLab.scene.label = labSelectedLabel();
  labResizeCanvas();

  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(function () {
      labResizeCanvas();
    });
    observer.observe(canvas);
    virtualLab.resizeObserver = observer;
  }

  window.addEventListener("resize", labResizeCanvas);

  const labTab = document.getElementById("tab-lab");
  if (labTab) {
    labTab.addEventListener("click", function () {
      window.setTimeout(labResizeCanvas, 80);
    });
  }
}

/**
 * Vẽ hình lọ thủy tinh nhỏ (chỉ bằng thẻ span và CSS).
 *
 * @returns {HTMLSpanElement}
 */
function labCreateBottleFigure() {
  const figure = document.createElement("span");
  figure.className = "bottle-figure";
  figure.setAttribute("aria-hidden", "true");

  const cap = document.createElement("span");
  cap.className = "bottle-cap";
  const body = document.createElement("span");
  body.className = "bottle-body";
  const liquid = document.createElement("span");
  liquid.className = "bottle-liquid";

  body.appendChild(liquid);
  figure.appendChild(cap);
  figure.appendChild(body);
  return figure;
}

/**
 * Tạo một nút lọ hóa chất trên giá.
 *
 * @param {Object} chemical
 * @returns {HTMLButtonElement}
 */
function labCreateBottleButton(chemical) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lab-bottle";
  button.setAttribute("data-code", chemical.code);
  button.setAttribute("aria-pressed", "false");
  button.title =
    chemical.name + " – trạng thái: " + chemical.state + ", màu: " + chemical.color;

  const liquidColor = labAdjustColor(labColorFromWord(chemical.color), -0.06);
  button.style.setProperty("--chem-color", labColorCss(liquidColor, 1));

  const text = document.createElement("span");
  text.className = "bottle-text";
  const formula = document.createElement("span");
  formula.className = "bottle-formula";
  formula.innerHTML = labFormatFormula(chemical.formula);
  const name = document.createElement("span");
  name.className = "bottle-name";
  name.textContent = chemical.name;
  text.appendChild(formula);
  text.appendChild(name);

  const badge = document.createElement("span");
  badge.className = "bottle-index";
  badge.setAttribute("aria-hidden", "true");

  button.appendChild(labCreateBottleFigure());
  button.appendChild(text);
  button.appendChild(badge);
  return button;
}

/**
 * Dựng các lọ hóa chất trên giá từ dữ liệu data/chemicals.json.
 */
function labRenderShelf() {
  const grid = virtualLab.shelfGrid;
  if (!grid) {
    return;
  }

  grid.innerHTML = "";

  for (let index = 0; index < virtualLab.chemicals.length; index += 1) {
    grid.appendChild(labCreateBottleButton(virtualLab.chemicals[index]));
  }
}

/**
 * Đồng bộ trạng thái chọn của các lọ và số thứ tự 1, 2.
 */
function labUpdateShelfSelection() {
  const buttons = virtualLab.shelfGrid.querySelectorAll("button[data-code]");

  for (let index = 0; index < buttons.length; index += 1) {
    const button = buttons[index];
    const code = button.getAttribute("data-code");
    let selectedIndex = -1;

    for (let item = 0; item < virtualLab.selected.length; item += 1) {
      if (virtualLab.selected[item].code === code) {
        selectedIndex = item;
        break;
      }
    }

    button.setAttribute("aria-pressed", selectedIndex === -1 ? "false" : "true");
    const badge = button.querySelector(".bottle-index");
    if (badge) {
      badge.textContent = selectedIndex === -1 ? "" : String(selectedIndex + 1);
    }
  }
}

/**
 * Hiển thị hai hóa chất đang chọn thành chip có nút bỏ chọn.
 */
function labRenderSelectedChips() {
  const box = virtualLab.selectionBox;
  if (!box) {
    return;
  }

  box.innerHTML = "";

  if (virtualLab.selected.length === 0) {
    const empty = document.createElement("span");
    empty.className = "lab-selection-empty";
    empty.textContent = "chưa chọn chất nào";
    box.appendChild(empty);
    return;
  }

  for (let index = 0; index < virtualLab.selected.length; index += 1) {
    const chemical = virtualLab.selected[index];
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "lab-chip";
    chip.setAttribute("data-code", chemical.code);
    chip.setAttribute("aria-label", "Bỏ chọn " + chemical.formula);
    chip.title = chemical.name;
    chip.innerHTML =
      labFormatFormula(chemical.formula) +
      '<span class="lab-chip-times" aria-hidden="true">×</span>';
    box.appendChild(chip);
  }
}

/**
 * Tạo các nút gợi ý cho những cặp chất có phản ứng trong dữ liệu.
 */
function labRenderSuggestions() {
  const box = virtualLab.suggestionBox;
  if (!box) {
    return;
  }

  box.innerHTML = "";

  const label = document.createElement("span");
  label.className = "lab-suggestions-label";
  label.textContent = "Gợi ý cặp có phản ứng:";
  box.appendChild(label);

  let count = 0;
  for (let index = 0; index < virtualLab.reactions.length; index += 1) {
    const reaction = virtualLab.reactions[index];
    if (reaction.reactants.length !== 2) {
      continue;
    }

    const first = virtualLab.chemicalsByFormula[reaction.reactants[0]];
    const second = virtualLab.chemicalsByFormula[reaction.reactants[1]];
    if (!first || !second) {
      continue;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "lab-suggestion";
    button.setAttribute("data-formulas", reaction.reactants.join("|"));
    button.innerHTML =
      labFormatFormula(first.formula) + " + " + labFormatFormula(second.formula);
    box.appendChild(button);
    count += 1;
  }

  box.hidden = count === 0;
}

/**
 * Chọn nhanh hai chất từ một nút gợi ý.
 *
 * @param {string} formulasText - Hai công thức ngăn cách bởi dấu "|".
 */
function labApplySuggestion(formulasText) {
  const formulas = String(formulasText).split("|");
  const picked = [];

  for (let index = 0; index < formulas.length; index += 1) {
    const chemical = virtualLab.chemicalsByFormula[formulas[index]];
    if (chemical) {
      picked.push(chemical);
    }
  }

  if (picked.length !== 2) {
    return;
  }

  virtualLab.selected = picked;
  labRenderSelectedChips();
  labUpdateShelfSelection();
  labClearWorkspace();
}

/**
 * Bật/tắt một hóa chất khi bấm vào lọ hoặc chip đã chọn.
 * Nếu đã chọn đủ 2 chất thì chất mới sẽ thay thế chất được chọn đầu tiên.
 *
 * @param {string} code
 */
function labToggleChemical(code) {
  const chemical = labFindChemical(code);
  if (!chemical) {
    return;
  }

  let foundIndex = -1;
  for (let index = 0; index < virtualLab.selected.length; index += 1) {
    if (virtualLab.selected[index].code === code) {
      foundIndex = index;
      break;
    }
  }

  if (foundIndex !== -1) {
    virtualLab.selected.splice(foundIndex, 1);
  } else {
    if (virtualLab.selected.length >= 2) {
      virtualLab.selected.shift();
    }
    virtualLab.selected.push(chemical);
  }

  labRenderSelectedChips();
  labUpdateShelfSelection();
  labClearWorkspace();
}

/**
 * Chia thời gian nhỏ hai chất: chất thứ nhất 0–0,62 giây, chất thứ hai 0,75–1,37 giây.
 *
 * @returns {Object[]}
 */
function labBuildPourSegments() {
  const segments = [];

  for (let index = 0; index < virtualLab.selected.length; index += 1) {
    segments.push({
      start: index * 0.75,
      end: index * 0.75 + 0.62,
      offset: index === 0 ? -20 : 20,
      color: labColorFromWord(virtualLab.selected[index].color),
      timer: 0
    });
  }

  return segments;
}

/**
 * Chuyển kết quả phân tích phản ứng thành cấu hình vẽ Canvas.
 *
 * @param {Object} effect
 * @returns {Object}
 */
function labBuildReactionConfig(effect) {
  const white = labColorFromWord("trắng");

  return {
    label: labSelectedLabel(),
    level: effect.hasLiquid ? 0.66 : 0,
    liquidColor: effect.liquidColor,
    cloudiness: effect.cloudiness,
    sediment: effect.precipitate ? 0.72 : 0,
    sedimentColor: effect.precipitate ? effect.precipitate.color : white,
    bubbles: effect.bubbles,
    heat: effect.heat,
    grains: Boolean(effect.precipitate),
    grainColor: effect.precipitate ? effect.precipitate.color : white,
    pourSegments: labBuildPourSegments()
  };
}

/**
 * Cấu hình cho trường hợp hai chất chỉ trộn lẫn vật lý.
 * Chất rắn vẫn tạo lớp bột dưới đáy nhưng không có bong bóng hay tỏa nhiệt.
 *
 * @returns {Object}
 */
function labBuildMixConfig() {
  let hasLiquid = false;
  let solidChemical = null;
  const liquidColors = [];

  for (let index = 0; index < virtualLab.selected.length; index += 1) {
    const chemical = virtualLab.selected[index];
    if (chemical.state === "lỏng" || chemical.state === "dung dịch") {
      hasLiquid = true;
      liquidColors.push(labColorFromWord(chemical.color));
    } else if (chemical.state === "rắn" && solidChemical === null) {
      solidChemical = chemical;
    }
  }

  const solidColor = solidChemical
    ? labColorFromWord(solidChemical.color)
    : labColorFromWord("trắng");

  return {
    label: labSelectedLabel(),
    level: hasLiquid ? 0.58 : 0,
    liquidColor: labBlendColors(liquidColors),
    cloudiness: 0,
    sediment: solidChemical ? (hasLiquid ? 0.24 : 0.5) : 0,
    sedimentColor: solidColor,
    bubbles: false,
    heat: false,
    grains: Boolean(solidChemical),
    grainColor: solidColor,
    pourSegments: labBuildPourSegments()
  };
}

/**
 * Xóa kết quả cũ, đưa cốc về trạng thái trống và cập nhật nhãn theo lựa chọn.
 */
function labClearWorkspace() {
  labStopAnimation();

  const scene = labCreateScene();
  scene.label = labSelectedLabel();
  virtualLab.scene = scene;
  labDrawScene();

  if (virtualLab.selected.length === 0) {
    labSetCanvasDescription("Cốc phản ứng trống, chưa có hóa chất.");
  } else {
    labSetCanvasDescription("Cốc phản ứng đang chờ: " + scene.label + ".");
  }

  labRenderObservationEmpty();
  labClearMessage();
}

/**
 * Rửa cốc: bỏ hết lựa chọn và xóa kết quả.
 */
function labResetAll() {
  virtualLab.selected = [];
  labRenderSelectedChips();
  labUpdateShelfSelection();
  labClearWorkspace();
}

/**
 * Xử lý nút "Nhỏ hóa chất / Tiến hành phản ứng".
 */
function labRunExperiment() {
  labClearMessage();

  if (virtualLab.chemicals.length === 0) {
    labShowMessage(
      "Dữ liệu hóa chất chưa tải xong. Hãy đợi một chút hoặc tải lại trang.",
      "error"
    );
    return;
  }

  if (virtualLab.selected.length !== 2) {
    labShowMessage("Hãy chọn đủ 2 hóa chất trên giá đựng trước khi tiến hành phản ứng.", "error");
    return;
  }

  const reaction = labFindReaction(virtualLab.selected);
  if (reaction === null) {
    labStartPhysicalMix();
    return;
  }

  labStartReaction(reaction);
}

/**
 * Chạy hoạt cảnh cho một phản ứng có trong dữ liệu.
 *
 * @param {Object} reaction
 */
function labStartReaction(reaction) {
  const effect = labAnalyzeReaction(reaction);
  labRenderObservation(effect);
  labPlayScene(labBuildReactionConfig(effect));
  labSetCanvasDescription(
    "Cốc phản ứng " + labSelectedLabel() + ": " + reaction.phenomenon
  );
}

/**
 * Chạy hoạt cảnh cho hai chất không phản ứng với nhau.
 */
function labStartPhysicalMix() {
  labRenderNoReaction(virtualLab.selected);
  labPlayScene(labBuildMixConfig());
  labSetCanvasDescription(
    "Cốc phản ứng " + labSelectedLabel() + ": hai chất trộn lẫn, không có hiện tượng hóa học."
  );
  labShowMessage(LAB_NO_REACTION_MESSAGE, "info");
}

/**
 * Đọc dữ liệu hóa chất và phản ứng, sau đó dựng giá đựng và nút gợi ý.
 */
async function labLoadData() {
  const status = virtualLab.loadStatus;

  try {
    const responses = await Promise.all([
      fetch("data/chemicals.json"),
      fetch("data/reactions.json")
    ]);

    if (!responses[0].ok || !responses[1].ok) {
      throw new Error("Không đọc được tệp dữ liệu.");
    }

    const chemicalsData = await responses[0].json();
    const reactionsData = await responses[1].json();
    const chemicals = Array.isArray(chemicalsData.chemicals) ? chemicalsData.chemicals : [];
    const reactions = Array.isArray(reactionsData.reactions) ? reactionsData.reactions : [];

    if (chemicals.length === 0) {
      throw new Error("Danh sách hóa chất đang trống.");
    }

    virtualLab.chemicals = chemicals;
    virtualLab.reactions = labPrepareReactions(reactions);
    virtualLab.chemicalsByFormula = {};

    for (let index = 0; index < chemicals.length; index += 1) {
      virtualLab.chemicalsByFormula[chemicals[index].formula] = chemicals[index];
    }

    labRenderShelf();
    labRenderSuggestions();
    labUpdateShelfSelection();

    if (status) {
      status.textContent =
        "Đã tải " + chemicals.length + " hóa chất và " +
        virtualLab.reactions.length + " phản ứng từ thư mục data/.";
      status.className = "lab-load-status is-ready";
    }
  } catch (error) {
    virtualLab.chemicals = [];

    if (status) {
      status.textContent =
        "Không tải được dữ liệu. Hãy mở trang bằng máy chủ cục bộ (python3 -m http.server 8000).";
      status.className = "lab-load-status is-error";
    }

    labShowMessage(
      "Không tải được data/chemicals.json và data/reactions.json. " +
      "Trình duyệt chặn fetch() khi mở trực tiếp tệp HTML, hãy chạy trang qua HTTP.",
      "error"
    );
  }
}

/**
 * Gắn sự kiện cho giá hóa chất, chip đã chọn, gợi ý và hai nút thao tác.
 */
function labBindEvents() {
  virtualLab.shelfGrid.addEventListener("click", function (event) {
    const button = event.target.closest("button[data-code]");
    if (button) {
      labToggleChemical(button.getAttribute("data-code"));
    }
  });

  virtualLab.selectionBox.addEventListener("click", function (event) {
    const button = event.target.closest("button[data-code]");
    if (button) {
      labToggleChemical(button.getAttribute("data-code"));
    }
  });

  virtualLab.suggestionBox.addEventListener("click", function (event) {
    const button = event.target.closest("button[data-formulas]");
    if (button) {
      labApplySuggestion(button.getAttribute("data-formulas"));
    }
  });

  virtualLab.reactButton.addEventListener("click", labRunExperiment);

  virtualLab.resetButton.addEventListener("click", function () {
    labResetAll();
    labShowMessage(
      "Đã rửa sạch cốc phản ứng. Chọn hai hóa chất khác để tiếp tục.",
      "info"
    );
  });
}

/**
 * Khởi động Mô-đun 2. Được gọi từ main.js sau khi DOM sẵn sàng.
 */
function setupVirtualLab() {
  const panel = document.getElementById("panel-lab");
  const shelfGrid = document.getElementById("lab-shelf-grid");
  const canvas = document.getElementById("lab-canvas");

  if (!panel || !shelfGrid || !canvas) {
    return;
  }

  virtualLab.shelfGrid = shelfGrid;
  virtualLab.suggestionBox = document.getElementById("lab-suggestions");
  virtualLab.selectionBox = document.getElementById("lab-selection");
  virtualLab.loadStatus = document.getElementById("lab-load-status");
  virtualLab.reactButton = document.getElementById("lab-react-button");
  virtualLab.resetButton = document.getElementById("lab-reset-button");
  virtualLab.messageBox = document.getElementById("lab-message");
  virtualLab.observationBox = document.getElementById("lab-observation");
  virtualLab.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  labSetupCanvas();
  labRenderSelectedChips();
  labRenderObservationEmpty();
  labBindEvents();
  labLoadData();
}
