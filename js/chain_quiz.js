"use strict";

/* =========================================================
   Mô-đun 3: Chinh phục chuỗi phản ứng
   - Dựng sơ đồ chuỗi từ data/reactions.json (mảng chains).
   - Chấm từng mắt xích: chất tạo thành, điều kiện, cân bằng.
   - Lưu thống kê lỗi vào localStorage và xuất tệp CSV.
   ========================================================= */

const CHAIN_STORAGE_KEY = "hoaHocThcs.chuoiPhanUng.v1";
const CHAIN_MAX_ATTEMPTS = 80;

// Ba nhóm lỗi dùng xuyên suốt: chấm điểm, gợi ý sửa bài, bảng thống kê và tệp CSV.
const CHAIN_ERROR_GROUPS = [
  {
    id: "formula",
    label: "Sai công thức hóa học",
    advice: "Ôn kí hiệu nguyên tố, hóa trị và cách viết nhóm nguyên tử."
  },
  {
    id: "condition",
    label: "Thiếu/sai điều kiện phản ứng",
    advice: "Ghi kèm nhiệt độ, xúc tác hoặc cách sục khí cho từng mắt xích."
  },
  {
    id: "balance",
    label: "Viết đúng chất nhưng chưa cân bằng",
    advice: "Đếm số nguyên tử mỗi nguyên tố ở hai vế rồi thêm hệ số."
  }
];

// Từ nối không mang nghĩa khi so sánh điều kiện.
const CHAIN_CONDITION_STOPWORDS = [
  "o", "trong", "vao", "co", "va", "cua", "cho", "voi", "thi", "la",
  "hoac", "khi", "do"
];

// Từ đồng nghĩa: học sinh có thể ghi "nung", "đun", "t°"... thay cho "nhiệt độ cao".
const CHAIN_CONDITION_EQUIVALENTS = {
  nhiet: ["nung", "dun", "nong", "to", "tang nhiet", "t"],
  nung: ["nhiet", "dun", "to"],
  dun: ["nhiet", "nung", "to"],
  nong: ["nhiet", "dun", "nung"],
  nuoc: ["hoa tan", "tan"],
  hoa: ["tan", "nuoc"],
  tan: ["hoa tan", "nuoc"],
  suc: ["dan", "thoi", "bom"],
  co2: ["cacbonic", "cacbon dioxit"],
  thuong: ["nguoi"],
  nguoi: ["thuong"]
};

// Cặp từ mâu thuẫn: phản ứng ở nhiệt độ thường thì không chấp nhận "nung/đun".
const CHAIN_CONDITION_CONFLICTS = [
  ["thuong", "cao"],
  ["thuong", "nung"],
  ["thuong", "dun"],
  ["nguoi", "cao"],
  ["nguoi", "nung"],
  ["nguoi", "dun"]
];

// Toàn bộ trạng thái của Mô-đun 3 gom vào một object cho dễ theo dõi.
const chainQuiz = {
  chains: [],
  reactionsById: {},
  activeId: "",
  attempts: [],
  storageAvailable: true,
  lastResult: null,
  elements: {}
};

/**
 * Chặn ký tự HTML khi chèn dữ liệu đọc từ file JSON vào giao diện.
 *
 * @param {string} text
 * @returns {string}
 */
function chainEscapeText(text) {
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
function chainFormatFormula(formula) {
  const safe = chainEscapeText(formula);
  return safe.replace(/([A-Za-z)])(\d+)/g, "$1<sub>$2</sub>");
}

/**
 * Chuẩn hóa chữ tiếng Việt để so sánh: bỏ dấu, bỏ chữ hoa, gộp khoảng trắng.
 * Nhờ vậy "Nhiệt độ cao", "nhiet do cao" và "NHIỆT ĐỘ CAO" được coi là như nhau.
 *
 * @param {string} text
 * @returns {string}
 */
function chainNormalizeText(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Tách câu thành các từ đã chuẩn hóa, bỏ dấu câu.
 *
 * @param {string} text
 * @returns {string[]}
 */
function chainWordsOf(text) {
  const words = chainNormalizeText(text).split(/[^a-z0-9]+/);
  const result = [];

  for (let index = 0; index < words.length; index += 1) {
    if (words[index] !== "") {
      result.push(words[index]);
    }
  }

  return result;
}

/**
 * Thêm một chuỗi vào mảng nếu chưa có (không thêm chuỗi rỗng).
 *
 * @param {string[]} list
 * @param {string} value
 */
function chainPushUnique(list, value) {
  if (value === "" || list.indexOf(value) !== -1) {
    return;
  }

  list.push(value);
}

/**
 * Thu các từ có nghĩa của một điều kiện, kèm từ đồng nghĩa.
 *
 * @param {string[]} target
 * @param {string} text
 */
function chainCollectConditionWords(target, text) {
  const words = chainWordsOf(text);

  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (CHAIN_CONDITION_STOPWORDS.indexOf(word) !== -1) {
      continue;
    }

    chainPushUnique(target, word);

    const extras = CHAIN_CONDITION_EQUIVALENTS[word] || [];
    for (let extra = 0; extra < extras.length; extra += 1) {
      chainPushUnique(target, extras[extra]);
    }
  }
}

/**
 * Tập điều kiện được chấp nhận cho một mắt xích.
 * Cụm điều kiện trong chuỗi là chính; điều kiện của phản ứng gốc chỉ được
 * chấp nhận khi học sinh ghi đúng cả cụm (tránh đoán sai theo từng từ rời).
 *
 * @param {Object} step
 * @returns {string[]}
 */
function chainBuildConditionTerms(step) {
  const terms = [];

  chainCollectConditionWords(terms, step.condition);
  chainPushUnique(terms, chainNormalizeText(step.condition));

  if (step.reactionCondition !== "" && step.reactionCondition !== step.condition) {
    chainPushUnique(terms, chainNormalizeText(step.reactionCondition));
  }

  return terms;
}

/**
 * Kiểm tra học sinh có ghi từ mâu thuẫn với điều kiện không.
 * Ví dụ phản ứng ở nhiệt độ thường mà ghi "nung" thì bị coi là sai.
 *
 * @param {string} inputText
 * @param {Object} step
 * @returns {boolean}
 */
function chainConditionConflicts(inputText, step) {
  const inputWords = chainWordsOf(inputText);
  if (inputWords.indexOf("khong") !== -1) {
    return true;
  }

  const expectedText =
    " " + chainNormalizeText(step.condition + " " + step.reactionCondition) + " ";

  for (let index = 0; index < CHAIN_CONDITION_CONFLICTS.length; index += 1) {
    const pair = CHAIN_CONDITION_CONFLICTS[index];
    const inputFirst = inputWords.indexOf(pair[0]) !== -1;
    const inputSecond = inputWords.indexOf(pair[1]) !== -1;
    const expectedFirst = expectedText.indexOf(" " + pair[0] + " ") !== -1;
    const expectedSecond = expectedText.indexOf(" " + pair[1] + " ") !== -1;

    if ((inputFirst && expectedSecond) || (inputSecond && expectedFirst)) {
      return true;
    }
  }

  return false;
}

/**
 * Kiểm tra câu trả lời điều kiện có chứa một cụm được chấp nhận hay không.
 *
 * @param {string} inputText
 * @param {string[]} terms
 * @returns {boolean}
 */
function chainConditionMatches(inputText, terms) {
  const padded = " " + inputText + " ";

  for (let index = 0; index < terms.length; index += 1) {
    if (padded.indexOf(" " + terms[index] + " ") !== -1) {
      return true;
    }
  }

  return false;
}

/**
 * Tạo kết quả chấm cho ô điều kiện.
 *
 * @param {boolean} ok
 * @param {string|null} category
 * @param {string} hint
 * @returns {Object}
 */
function chainConditionField(ok, category, hint) {
  return { type: "condition", ok: ok, category: category, hint: hint };
}

/**
 * Tạo kết quả chấm cho ô công thức / phương trình.
 *
 * @param {boolean} ok
 * @param {string|null} category
 * @param {string} hint
 * @returns {Object}
 */
function chainFormulaField(ok, category, hint) {
  return { type: "formula", ok: ok, category: category, hint: hint };
}

/**
 * Chấm ô điều kiện của một mắt xích.
 *
 * @param {string} rawInput
 * @param {Object} step
 * @returns {Object}
 */
function chainCheckCondition(rawInput, step) {
  const input = chainNormalizeText(rawInput);
  const expected = step.condition || "điều kiện phù hợp";

  if (input === "") {
    return chainConditionField(
      false,
      "condition",
      "Mắt xích (" + step.number + ") thiếu điều kiện. Cần ghi: " + expected + "."
    );
  }

  if (chainConditionConflicts(input, step)) {
    return chainConditionField(
      false,
      "condition",
      "Điều kiện chưa đúng với mắt xích (" + step.number + "). Cần ghi: " + expected + "."
    );
  }

  if (chainConditionMatches(input, chainBuildConditionTerms(step))) {
    return chainConditionField(true, null, "Điều kiện chính xác.");
  }

  return chainConditionField(
    false,
    "condition",
    "Điều kiện chưa đúng. Gợi ý: " + expected + "."
  );
}

/**
 * Chuẩn bị toàn bộ chuỗi: tách sẵn từng bước và nối với phản ứng gốc.
 *
 * @param {Object[]} rawChains
 * @param {Object} reactionsById
 * @returns {Object[]}
 */
function chainPrepareChains(rawChains, reactionsById) {
  const chains = [];

  for (let index = 0; index < rawChains.length; index += 1) {
    const chain = chainPrepareChain(rawChains[index], reactionsById, chains.length);
    if (chain !== null) {
      chains.push(chain);
    }
  }

  return chains;
}

/**
 * Chuẩn bị một chuỗi. Trả về null nếu dữ liệu thiếu chất đầu hoặc chất cuối.
 *
 * @param {Object} raw
 * @param {Object} reactionsById
 * @param {number} order
 * @returns {Object|null}
 */
function chainPrepareChain(raw, reactionsById, order) {
  if (!raw || !Array.isArray(raw.steps) || raw.steps.length === 0) {
    return null;
  }

  const steps = chainPrepareSteps(raw.steps, reactionsById);
  if (steps === null) {
    return null;
  }

  const nodes = [steps[0].from];
  for (let index = 0; index < steps.length; index += 1) {
    nodes.push(steps[index].to);
  }

  chainMarkHiddenNodes(steps);

  return {
    id: raw.id || "chain-" + (order + 1),
    title: String(raw.title || "Chuỗi phản ứng"),
    description: String(raw.description || ""),
    nodes: nodes,
    steps: steps
  };
}

/**
 * Chuẩn bị từng bước của một chuỗi. Trả về null nếu có bước thiếu chất.
 *
 * @param {Object[]} rawSteps
 * @param {Object} reactionsById
 * @returns {Object[]|null}
 */
function chainPrepareSteps(rawSteps, reactionsById) {
  const steps = [];

  for (let index = 0; index < rawSteps.length; index += 1) {
    const step = chainPrepareStep(rawSteps[index], reactionsById, index);
    if (step === null) {
      return null;
    }

    steps.push(step);
  }

  return steps;
}

/**
 * Chuẩn bị một bước: chất đầu, chất cuối, điều kiện và phản ứng gốc.
 *
 * @param {Object} rawStep
 * @param {Object} reactionsById
 * @param {number} index
 * @returns {Object|null}
 */
function chainPrepareStep(rawStep, reactionsById, index) {
  const from = String(rawStep.from || "").trim();
  const to = String(rawStep.to || "").trim();

  if (from === "" || to === "") {
    return null;
  }

  const reaction = reactionsById[rawStep.reactionId] || {};

  return {
    number: index + 1,
    from: from,
    to: to,
    condition: String(rawStep.condition || reaction.condition || "").trim(),
    reactionCondition: String(reaction.condition || "").trim(),
    equation: String(reaction.equation || "").trim()
  };
}

/**
 * Đánh dấu ô chất bị ẩn: mọi nút ở giữa, giữ chất đầu và chất cuối làm mốc.
 *
 * @param {Object[]} steps
 */
function chainMarkHiddenNodes(steps) {
  for (let index = 0; index < steps.length; index += 1) {
    steps[index].toHidden = index < steps.length - 1;
  }
}

/**
 * Bỏ khoảng trắng để so sánh công thức: "Ca (OH) 2" và "Ca(OH)2" là một.
 *
 * @param {string} text
 * @returns {string}
 */
function chainCanonicalFormula(text) {
  return String(text).replace(/\s+/g, "");
}

/**
 * Tách phương trình thành hai vế theo dấu mũi tên hoặc dấu "=".
 *
 * @param {string} text
 * @returns {{leftText: string, rightText: string}|null}
 */
function chainSplitEquation(text) {
  const parts = String(text).split(/->|=>|→|⟶|=/);
  if (parts.length < 2) {
    return null;
  }

  return { leftText: parts[0], rightText: parts[1] };
}

/**
 * Đọc một công thức an toàn: trả về lỗi thay vì ném exception.
 *
 * @param {string} formula
 * @returns {{ok: boolean, atoms: Object}}
 */
function chainAtomsOf(formula) {
  try {
    return { ok: true, atoms: parseFormula(formula) };
  } catch (error) {
    return { ok: false, atoms: {} };
  }
}

/**
 * Cộng số nguyên tử của một chất vào tổng, có nhân hệ số.
 *
 * @param {Object} target
 * @param {Object} source
 * @param {number} multiplier
 */
function chainAddAtoms(target, source, multiplier) {
  const elements = Object.keys(source);

  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    target[element] = (target[element] || 0) + source[element] * multiplier;
  }
}

/**
 * Phân tích một vế phương trình thành danh sách chất và tổng số nguyên tử.
 * Hệ số đứng trước công thức được nhân vào; trạng thái (r), (k), (dd)... bị bỏ.
 *
 * @param {string} sideText
 * @returns {{ok: boolean, formulas: string[], atoms: Object}}
 */
function chainParseSide(sideText) {
  const terms = String(sideText).split("+");
  const formulas = [];
  const atoms = {};

  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index].trim();
    if (term === "") {
      continue;
    }

    const cleaned = term.replace(/\s*\((r|k|l|dd|aq|s|g)\)\s*$/i, "");
    const match = cleaned.match(/^(\d*)\s*(.+)$/);
    if (match === null) {
      return { ok: false, formulas: [], atoms: {} };
    }

    const coefficient = match[1] === "" ? 1 : Number(match[1]);
    const formula = match[2].replace(/\s+/g, "");
    if (!(coefficient > 0)) {
      return { ok: false, formulas: [], atoms: {} };
    }

    const parsed = chainAtomsOf(formula);
    if (!parsed.ok) {
      return { ok: false, formulas: [], atoms: {} };
    }

    formulas.push(formula);
    chainAddAtoms(atoms, parsed.atoms, coefficient);
  }

  if (formulas.length === 0) {
    return { ok: false, formulas: [], atoms: {} };
  }

  return { ok: true, formulas: formulas, atoms: atoms };
}

/**
 * Mô tả số nguyên tử để đưa vào gợi ý: { Ca: 1, O: 1 } -> "1 Ca, 1 O".
 *
 * @param {Object} atoms
 * @returns {string}
 */
function chainDescribeAtoms(atoms) {
  const elements = Object.keys(atoms);
  const parts = [];

  for (let index = 0; index < elements.length; index += 1) {
    parts.push(atoms[elements[index]] + " " + elements[index]);
  }

  return parts.join(", ");
}

/**
 * So sánh hai vế theo tập nguyên tố.
 * Trả về chuỗi rỗng nếu hai vế có cùng các nguyên tố.
 *
 * @param {Object} leftAtoms
 * @param {Object} rightAtoms
 * @returns {string}
 */
function chainElementDifference(leftAtoms, rightAtoms) {
  const leftKeys = Object.keys(leftAtoms);
  const rightKeys = Object.keys(rightAtoms);
  const leftOnly = [];
  const rightOnly = [];

  for (let index = 0; index < leftKeys.length; index += 1) {
    if (rightAtoms[leftKeys[index]] === undefined) {
      leftOnly.push(leftKeys[index]);
    }
  }
  for (let index = 0; index < rightKeys.length; index += 1) {
    if (leftAtoms[rightKeys[index]] === undefined) {
      rightOnly.push(rightKeys[index]);
    }
  }

  const parts = [];
  if (leftOnly.length > 0) {
    parts.push("vế trái có " + leftOnly.join(", ") + " nhưng vế phải không có");
  }
  if (rightOnly.length > 0) {
    parts.push("vế phải có " + rightOnly.join(", ") + " nhưng vế trái không có");
  }

  return parts.join("; ");
}

/**
 * Tìm nguyên tố đầu tiên bị lệch số nguyên tử giữa hai vế.
 * Trả về chuỗi rỗng nếu mọi nguyên tố đã bằng nhau.
 *
 * @param {Object} leftAtoms
 * @param {Object} rightAtoms
 * @returns {string}
 */
function chainFindAtomMismatch(leftAtoms, rightAtoms) {
  const leftKeys = Object.keys(leftAtoms);

  for (let index = 0; index < leftKeys.length; index += 1) {
    const element = leftKeys[index];
    const rightCount = rightAtoms[element] || 0;
    if (rightCount !== leftAtoms[element]) {
      return element + ": vế trái " + leftAtoms[element] + ", vế phải " + rightCount;
    }
  }

  return "";
}

/**
 * Kiểm tra danh sách chất có chứa công thức cần tìm không.
 *
 * @param {string[]} formulas
 * @param {string} expected
 * @returns {boolean}
 */
function chainContainsFormula(formulas, expected) {
  const target = chainCanonicalFormula(expected);

  for (let index = 0; index < formulas.length; index += 1) {
    if (chainCanonicalFormula(formulas[index]) === target) {
      return true;
    }
  }

  return false;
}

/**
 * Chấm khi học sinh viết cả phương trình vào ô chất.
 * Phân biệt rõ: sai công thức (thiếu chất, sai nguyên tố) và chưa cân bằng (lệch hệ số).
 *
 * @param {string} raw
 * @param {Object} step
 * @returns {Object}
 */
function chainCheckEquationAnswer(raw, step) {
  const sides = chainSplitEquation(raw);
  const left = chainParseSide(sides.leftText);
  const right = chainParseSide(sides.rightText);

  if (!left.ok || !right.ok) {
    return chainFormulaField(
      false,
      "formula",
      "Không đọc được phương trình. Hãy viết dạng " + step.from + " -> ... -> " + step.to + "."
    );
  }

  if (!chainContainsFormula(right.formulas, step.to)) {
    return chainFormulaField(
      false,
      "formula",
      "Vế phải chưa có " + step.to + ". Mắt xích này phải tạo ra " + step.to + "."
    );
  }

  if (!chainContainsFormula(left.formulas, step.from)) {
    return chainFormulaField(
      false,
      "formula",
      "Phương trình cần bắt đầu từ " + step.from + "."
    );
  }

  const elementProblem = chainElementDifference(left.atoms, right.atoms);
  if (elementProblem !== "") {
    return chainFormulaField(
      false,
      "formula",
      "Hai vế chưa cùng nguyên tố: " + elementProblem + ". Kiểm tra lại công thức sản phẩm."
    );
  }

  return chainCheckEquationBalance(left.atoms, right.atoms);
}

/**
 * So sánh số nguyên tử hai vế để phân biệt "đã cân bằng" và "chưa cân bằng".
 *
 * @param {Object} leftAtoms
 * @param {Object} rightAtoms
 * @returns {Object}
 */
function chainCheckEquationBalance(leftAtoms, rightAtoms) {
  const atomProblem = chainFindAtomMismatch(leftAtoms, rightAtoms);

  if (atomProblem === "") {
    return chainFormulaField(true, null, "Phương trình đã cân bằng.");
  }

  return chainFormulaField(
    false,
    "balance",
    "Đúng chất nhưng chưa cân bằng (" + atomProblem + "). Hãy thêm hệ số."
  );
}

/**
 * Giải thích vì sao công thức nhập vào chưa đúng.
 *
 * @param {Object} typedAtoms
 * @param {Object} expectedAtoms
 * @returns {string}
 */
function chainExplainAtomDifference(typedAtoms, expectedAtoms) {
  const problems = [];
  const expectedKeys = Object.keys(expectedAtoms);

  for (let index = 0; index < expectedKeys.length; index += 1) {
    const element = expectedKeys[index];
    const typedCount = typedAtoms[element] || 0;

    if (typedCount === 0) {
      problems.push("thiếu " + element);
    } else if (typedCount !== expectedAtoms[element]) {
      problems.push("sai chỉ số " + element);
    }
  }

  const typedKeys = Object.keys(typedAtoms);
  for (let index = 0; index < typedKeys.length; index += 1) {
    if (expectedAtoms[typedKeys[index]] === undefined) {
      problems.push("thừa " + typedKeys[index]);
    }
  }

  if (problems.length === 0) {
    return "Kiểm tra lại công thức.";
  }

  return "Lỗi: " + problems.join(", ") + ".";
}

/**
 * Chấm khi học sinh chỉ viết một công thức.
 *
 * @param {string} raw
 * @param {Object} step
 * @returns {Object}
 */
function chainCheckFormulaAnswer(raw, step) {
  const typed = chainCanonicalFormula(raw);
  const expected = chainCanonicalFormula(step.to);

  if (typed === expected) {
    return chainFormulaField(true, null, "Công thức chính xác.");
  }

  if (typed.toLowerCase() === expected.toLowerCase()) {
    return chainFormulaField(
      false,
      "formula",
      "Đúng chất nhưng sai chữ hoa/chữ thường. Viết đúng là " + step.to + "."
    );
  }

  if (/^[0-9]/.test(typed)) {
    return chainFormulaField(
      false,
      "formula",
      "Chỉ cần ghi công thức chất, không thêm hệ số. Đáp án: " + step.to + "."
    );
  }

  return chainBuildFormulaHint(typed, expected);
}

/**
 * Tạo gợi ý chi tiết khi công thức nhập vào khác công thức đúng.
 *
 * @param {string} typed
 * @param {string} expected
 * @returns {Object}
 */
function chainBuildFormulaHint(typed, expected) {
  const typedAtoms = chainAtomsOf(typed);

  if (!typedAtoms.ok) {
    return chainFormulaField(
      false,
      "formula",
      "Không đọc được công thức \"" + typed + "\". Hãy viết như " + expected + "."
    );
  }

  const expectedAtoms = parseFormula(expected);
  return chainFormulaField(
    false,
    "formula",
    "Bạn nhập " + typed + " (" + chainDescribeAtoms(typedAtoms.atoms) + ") nhưng cần " +
      chainDescribeAtoms(expectedAtoms) + ". " +
      chainExplainAtomDifference(typedAtoms.atoms, expectedAtoms)
  );
}

/**
 * Chấm ô chất còn thiếu: chấp nhận công thức hoặc cả phương trình.
 *
 * @param {string} raw
 * @param {Object} step
 * @returns {Object}
 */
function chainCheckSubstanceAnswer(raw, step) {
  const text = String(raw || "").trim();

  if (text === "") {
    return chainFormulaField(
      false,
      "formula",
      "Chưa điền chất ở mắt xích (" + step.number + "). Gợi ý: sản phẩm gồm " +
        chainDescribeAtoms(parseFormula(step.to)) + "."
    );
  }

  if (chainSplitEquation(text) !== null) {
    return chainCheckEquationAnswer(text, step);
  }

  return chainCheckFormulaAnswer(text, step);
}

/**
 * Chấm toàn bộ chuỗi và gom lỗi theo 3 nhóm.
 *
 * @param {Object} chain
 * @param {{formulas: Object, conditions: Object}} answers
 * @returns {Object}
 */
function chainGrade(chain, answers) {
  const steps = [];
  const errors = { formula: 0, condition: 0, balance: 0 };
  let correct = 0;
  let total = 0;

  for (let index = 0; index < chain.steps.length; index += 1) {
    const step = chain.steps[index];
    const fields = chainGradeStepFields(step, answers);
    const counts = chainCountFields(fields, errors);

    correct += counts.correct;
    total += counts.total;

    steps.push({
      number: step.number,
      from: step.from,
      to: step.to,
      fields: fields,
      ok: counts.ok
    });
  }

  const percent = total === 0 ? 0 : Math.round((correct / total) * 100);

  return {
    chainId: chain.id,
    chainTitle: chain.title,
    checkedAt: Date.now(),
    steps: steps,
    correct: correct,
    total: total,
    percent: percent,
    errors: errors,
    isPerfect: total > 0 && correct === total
  };
}

/**
 * Đếm số ô đúng của một mắt xích và cộng dồn lỗi theo nhóm.
 *
 * @param {Object[]} fields
 * @param {Object} errors
 * @returns {{correct: number, total: number, ok: boolean}}
 */
function chainCountFields(fields, errors) {
  let correct = 0;
  let ok = true;

  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];

    if (field.ok) {
      correct += 1;
    } else {
      ok = false;
      errors[field.category] += 1;
    }
  }

  return { correct: correct, total: fields.length, ok: ok };
}

/**
 * Chấm các ô của một mắt xích: ô chất bị ẩn và ô điều kiện.
 *
 * @param {Object} step
 * @param {{formulas: Object, conditions: Object}} answers
 * @returns {Object[]}
 */
function chainGradeStepFields(step, answers) {
  const fields = [];

  if (step.toHidden) {
    fields.push(chainCheckSubstanceAnswer(answers.formulas[step.number] || "", step));
  }

  fields.push(chainCheckCondition(answers.conditions[step.number] || "", step));
  return fields;
}

/**
 * Tìm chuỗi theo id.
 *
 * @param {string} id
 * @returns {Object|null}
 */
function chainFindChain(id) {
  for (let index = 0; index < chainQuiz.chains.length; index += 1) {
    if (chainQuiz.chains[index].id === id) {
      return chainQuiz.chains[index];
    }
  }

  return null;
}

/**
 * Lấy chuỗi đang mở.
 *
 * @returns {Object|null}
 */
function chainActiveChain() {
  return chainFindChain(chainQuiz.activeId);
}

/**
 * Dựng các nút chọn chuỗi từ dữ liệu.
 */
function chainRenderTabs() {
  const box = chainQuiz.elements.tabs;
  box.innerHTML = "";

  for (let index = 0; index < chainQuiz.chains.length; index += 1) {
    const chain = chainQuiz.chains[index];
    const button = document.createElement("button");

    button.type = "button";
    button.className = "chain-tab";
    button.setAttribute("data-chain", chain.id);
    button.setAttribute("aria-pressed", "false");
    button.innerHTML =
      '<span class="chain-tab-index">Chuỗi ' + (index + 1) + "</span>" +
      '<span class="chain-tab-title">' + chainEscapeText(chain.title) + "</span>";

    box.appendChild(button);
  }
}

/**
 * Đồng bộ trạng thái nhấn của các nút chọn chuỗi.
 */
function chainUpdateTabStates() {
  const buttons = chainQuiz.elements.tabs.querySelectorAll("button[data-chain]");

  for (let index = 0; index < buttons.length; index += 1) {
    const button = buttons[index];
    const isActive = button.getAttribute("data-chain") === chainQuiz.activeId;
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  }
}

/**
 * Dựng sơ đồ: các ô chất nối với nhau bằng mũi tên có số thứ tự.
 * Ô chất ở giữa bị thay bằng input để học sinh điền.
 *
 * @param {Object} chain
 */
function chainRenderBoard(chain) {
  const board = chainQuiz.elements.board;
  board.innerHTML = "";

  for (let index = 0; index < chain.nodes.length; index += 1) {
    board.appendChild(chainCreateNode(chain, index));

    if (index < chain.steps.length) {
      board.appendChild(chainCreateArrow(chain.steps[index]));
    }
  }

  chainRenderConditions(chain);
  chainQuiz.elements.conditions.hidden = false;
}

/**
 * Tạo một ô chất trong sơ đồ (ô đã cho hoặc ô cần điền).
 *
 * @param {Object} chain
 * @param {number} index
 * @returns {HTMLElement}
 */
function chainCreateNode(chain, index) {
  const isBlank = index > 0 && index < chain.nodes.length - 1;

  if (!isBlank) {
    const shown = document.createElement("span");
    shown.className = "chain-node";
    shown.innerHTML = chainFormatFormula(chain.nodes[index]);
    return shown;
  }

  const step = chain.steps[index - 1];
  const label = document.createElement("label");
  label.className = "chain-node chain-node-blank";

  const mark = document.createElement("span");
  mark.className = "chain-node-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = "?";

  const input = document.createElement("input");
  input.type = "text";
  input.className = "chain-node-input";
  input.setAttribute("data-chain-field", "formula");
  input.setAttribute("data-chain-step", String(step.number));
  input.setAttribute("autocomplete", "off");
  input.setAttribute("autocapitalize", "characters");
  input.setAttribute("spellcheck", "false");
  input.placeholder = "công thức";
  input.setAttribute(
    "aria-label",
    "Chất tạo thành ở mắt xích " + step.number + ", bắt đầu từ " + step.from
  );

  label.appendChild(mark);
  label.appendChild(input);
  return label;
}

/**
 * Tạo mũi tên có số thứ tự cho một mắt xích.
 *
 * @param {Object} step
 * @returns {HTMLElement}
 */
function chainCreateArrow(step) {
  const group = document.createElement("div");
  group.className = "chain-arrow-group";
  group.setAttribute("data-chain-arrow", String(step.number));

  const badge = document.createElement("span");
  badge.className = "chain-step-badge";
  badge.textContent = "(" + step.number + ")";

  const arrow = document.createElement("span");
  arrow.className = "chain-arrow";
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";

  group.appendChild(badge);
  group.appendChild(arrow);
  return group;
}

/**
 * Dựng các ô điền điều kiện, mỗi ô ứng với một mũi tên.
 *
 * @param {Object} chain
 */
function chainRenderConditions(chain) {
  const grid = chainQuiz.elements.conditionGrid;
  grid.innerHTML = "";

  for (let index = 0; index < chain.steps.length; index += 1) {
    grid.appendChild(chainCreateConditionField(chain.steps[index]));
  }
}

/**
 * Tạo một ô điều kiện kèm nhãn "(số) chất đầu → chất cuối".
 *
 * @param {Object} step
 * @returns {HTMLElement}
 */
function chainCreateConditionField(step) {
  const field = document.createElement("div");
  field.className = "chain-condition-field";

  const inputId = "chain-condition-" + step.number;
  const label = document.createElement("label");
  label.setAttribute("for", inputId);
  label.innerHTML =
    '<span class="chain-condition-number">(' + step.number + ")</span> " +
    chainFormatFormula(step.from) + " → " + chainFormatFormula(step.to);

  const input = document.createElement("input");
  input.type = "text";
  input.id = inputId;
  input.className = "chain-condition-input";
  input.setAttribute("data-chain-field", "condition");
  input.setAttribute("data-chain-step", String(step.number));
  input.setAttribute("autocomplete", "off");
  input.setAttribute("placeholder", "đun nóng, thêm nước…");
  input.setAttribute(
    "aria-label",
    "Điều kiện cho mắt xích " + step.number + ": " + step.from + " → " + step.to
  );

  field.appendChild(label);
  field.appendChild(input);
  return field;
}

/**
 * Đọc câu trả lời hiện tại của học sinh.
 *
 * @param {Object} chain
 * @returns {{formulas: Object, conditions: Object}}
 */
function chainReadAnswers(chain) {
  const answers = { formulas: {}, conditions: {} };

  for (let index = 0; index < chain.steps.length; index += 1) {
    const number = chain.steps[index].number;
    answers.formulas[number] = chainReadInput("formula", number);
    answers.conditions[number] = chainReadInput("condition", number);
  }

  return answers;
}

/**
 * Đọc giá trị một ô nhập theo loại và số thứ tự mắt xích.
 *
 * @param {string} field
 * @param {number} stepNumber
 * @returns {string}
 */
function chainReadInput(field, stepNumber) {
  const input = document.querySelector(
    '[data-chain-field="' + field + '"][data-chain-step="' + stepNumber + '"]'
  );

  return input === null ? "" : input.value;
}

/**
 * Đếm số ô học sinh đã điền (dùng để chặn bài nộp trống).
 *
 * @param {{formulas: Object, conditions: Object}} answers
 * @returns {number}
 */
function chainCountFilled(answers) {
  const lists = [answers.formulas, answers.conditions];
  let count = 0;

  for (let listIndex = 0; listIndex < lists.length; listIndex += 1) {
    const list = lists[listIndex];
    const keys = Object.keys(list);

    for (let index = 0; index < keys.length; index += 1) {
      if (String(list[keys[index]]).trim() !== "") {
        count += 1;
      }
    }
  }

  return count;
}

/**
 * Tô màu xanh/đỏ cho ô nhập và mũi tên theo kết quả chấm.
 *
 * @param {Object} result
 */
function chainApplyMarks(result) {
  for (let index = 0; index < result.steps.length; index += 1) {
    const step = result.steps[index];
    const arrow = document.querySelector('[data-chain-arrow="' + step.number + '"]');

    if (arrow !== null) {
      arrow.classList.toggle("is-correct", step.ok);
      arrow.classList.toggle("is-wrong", !step.ok);
    }

    for (let fieldIndex = 0; fieldIndex < step.fields.length; fieldIndex += 1) {
      const field = step.fields[fieldIndex];
      const input = document.querySelector(
        '[data-chain-field="' + field.type + '"][data-chain-step="' + step.number + '"]'
      );

      if (input === null) {
        continue;
      }

      input.classList.toggle("is-correct", field.ok);
      input.classList.toggle("is-wrong", !field.ok);
      input.setAttribute("aria-invalid", field.ok ? "false" : "true");
    }
  }
}

/**
 * Xóa màu đúng/sai và trạng thái lỗi trên mọi ô của Mô-đun 3.
 */
function chainClearMarks() {
  const inputs = document.querySelectorAll("#panel-chain input[data-chain-field]");

  for (let index = 0; index < inputs.length; index += 1) {
    inputs[index].classList.remove("is-correct", "is-wrong");
    inputs[index].setAttribute("aria-invalid", "false");
  }

  const arrows = document.querySelectorAll("#panel-chain [data-chain-arrow]");
  for (let index = 0; index < arrows.length; index += 1) {
    arrows[index].classList.remove("is-correct", "is-wrong");
  }
}

/**
 * Mở một chuỗi: cập nhật mô tả, dựng lại sơ đồ và xóa bài làm cũ.
 *
 * @param {string} id
 */
function chainSelectChain(id) {
  const chain = chainFindChain(id);
  if (chain === null) {
    return;
  }

  chainQuiz.activeId = chain.id;
  chainQuiz.elements.description.textContent = chain.description;
  chainUpdateTabStates();
  chainResetChain();
  chainQuiz.elements.checkButton.disabled = false;
  chainQuiz.elements.resetButton.disabled = false;
}

/**
 * Xóa bài làm của chuỗi đang mở (giữ nguyên dữ liệu thống kê đã lưu).
 */
function chainResetChain() {
  const chain = chainActiveChain();
  if (chain === null) {
    return;
  }

  chainRenderBoard(chain);
  chainClearMarks();
  chainClearMessage();

  chainQuiz.lastResult = null;
  const resultBox = chainQuiz.elements.result;
  resultBox.hidden = true;
  resultBox.innerHTML = "";
}

/**
 * Hiện thông báo ngay dưới hai nút thao tác.
 *
 * @param {string} message
 * @param {string} tone - "error", "success" hoặc "info".
 */
function chainShowMessage(message, tone) {
  const box = chainQuiz.elements.message;
  if (!box) {
    return;
  }

  box.textContent = message;

  if (tone === "success") {
    box.className = "form-message is-success";
  } else if (tone === "info") {
    box.className = "form-message is-info";
  } else {
    box.className = "form-message is-error";
  }

  box.hidden = false;
}

/**
 * Ẩn thông báo dưới hai nút thao tác.
 */
function chainClearMessage() {
  const box = chainQuiz.elements.message;
  if (!box) {
    return;
  }

  box.textContent = "";
  box.hidden = true;
}

/**
 * Tìm thông tin của một nhóm lỗi theo id.
 *
 * @param {string} id
 * @returns {Object}
 */
function chainErrorGroup(id) {
  for (let index = 0; index < CHAIN_ERROR_GROUPS.length; index += 1) {
    if (CHAIN_ERROR_GROUPS[index].id === id) {
      return CHAIN_ERROR_GROUPS[index];
    }
  }

  return CHAIN_ERROR_GROUPS[0];
}

/**
 * Viết một câu nhận xét ngắn cho phần đầu khung kết quả.
 *
 * @param {Object} result
 * @returns {string}
 */
function chainScoreNote(result) {
  if (result.isPerfect) {
    return "Chính xác toàn bộ, kết quả đã được lưu để thống kê.";
  }

  const remaining = result.total - result.correct;
  return "Còn " + remaining + " ô cần sửa. Xem gợi ý theo từng nhóm lỗi bên dưới.";
}

/**
 * Hiển thị điểm và phần gợi ý sửa lỗi của lần kiểm tra vừa rồi.
 *
 * @param {Object} result
 */
function chainRenderResult(result) {
  const box = chainQuiz.elements.result;
  box.innerHTML = "";
  box.hidden = false;

  const header = document.createElement("div");
  header.className = "chain-score " + (result.isPerfect ? "is-perfect" : "is-partial");
  header.innerHTML =
    '<div class="chain-score-text">' +
      "<strong>" + result.correct + "/" + result.total + " ô đúng</strong>" +
      "<span>" + chainScoreNote(result) + "</span>" +
    "</div>" +
    '<span class="chain-score-percent">' + result.percent + "%</span>";

  const progress = document.createElement("div");
  progress.className = "progress";
  progress.setAttribute("role", "img");
  progress.setAttribute("aria-label", "Tỉ lệ ô đúng: " + result.percent + "%");

  const bar = document.createElement("div");
  bar.className = "progress-bar";
  bar.style.width = result.percent + "%";
  progress.appendChild(bar);

  const list = document.createElement("ol");
  list.className = "chain-feedback";

  for (let index = 0; index < result.steps.length; index += 1) {
    list.appendChild(chainCreateFeedbackStep(result.steps[index]));
  }

  box.appendChild(header);
  box.appendChild(progress);
  box.appendChild(list);
}

/**
 * Tạo một dòng gợi ý cho từng mắt xích.
 *
 * @param {Object} step
 * @returns {HTMLElement}
 */
function chainCreateFeedbackStep(step) {
  const item = document.createElement("li");
  item.className = "chain-feedback-step " + (step.ok ? "is-correct" : "is-wrong");
  item.appendChild(chainCreateFeedbackHead(step));

  const hints = [];
  const categories = [];

  for (let index = 0; index < step.fields.length; index += 1) {
    const field = step.fields[index];
    if (!field.ok) {
      hints.push(field.hint);
      chainPushUnique(categories, field.category);
    }
  }

  const hintList = chainCreateHintList(hints);
  const chipBox = chainCreateErrorChips(categories);

  if (hintList !== null) {
    item.appendChild(hintList);
  }
  if (chipBox !== null) {
    item.appendChild(chipBox);
  }

  return item;
}

/**
 * Tạo dòng tiêu đề "(số) chất đầu → chất cuối" và nhận xét đúng/sai.
 *
 * @param {Object} step
 * @returns {HTMLElement}
 */
function chainCreateFeedbackHead(step) {
  const head = document.createElement("div");
  head.className = "chain-feedback-head";

  const title = document.createElement("span");
  title.className = "chain-feedback-title";
  title.innerHTML =
    "(" + step.number + ") " + chainFormatFormula(step.from) +
    " → " + chainFormatFormula(step.to);

  const verdict = document.createElement("span");
  verdict.className = "chain-feedback-verdict";
  verdict.textContent = step.ok ? "Đúng" : "Cần sửa";

  head.appendChild(title);
  head.appendChild(verdict);
  return head;
}

/**
 * Tạo danh sách gợi ý sửa lỗi. Trả về null nếu mắt xích không có lỗi.
 *
 * @param {string[]} hints
 * @returns {HTMLElement|null}
 */
function chainCreateHintList(hints) {
  if (hints.length === 0) {
    return null;
  }

  const list = document.createElement("ul");
  list.className = "chain-feedback-hints";

  for (let index = 0; index < hints.length; index += 1) {
    const item = document.createElement("li");
    item.textContent = hints[index];
    list.appendChild(item);
  }

  return list;
}

/**
 * Tạo các nhãn phân loại lỗi của một mắt xích.
 *
 * @param {string[]} categories
 * @returns {HTMLElement|null}
 */
function chainCreateErrorChips(categories) {
  if (categories.length === 0) {
    return null;
  }

  const box = document.createElement("div");
  box.className = "chain-error-chips";

  for (let index = 0; index < categories.length; index += 1) {
    const group = chainErrorGroup(categories[index]);
    const chip = document.createElement("span");
    chip.className = "chain-error-chip is-" + group.id;
    chip.textContent = group.label;
    box.appendChild(chip);
  }

  return box;
}

/**
 * Đọc lịch sử luyện tập từ localStorage; dữ liệu hỏng thì bỏ qua.
 *
 * @returns {Object[]}
 */
function chainLoadAttempts() {
  return chainParseStoredAttempts(chainReadStoredText());
}

/**
 * Đọc chuỗi JSON đã lưu. Trả về null nếu trình duyệt chặn localStorage.
 *
 * @returns {string|null}
 */
function chainReadStoredText() {
  try {
    return localStorage.getItem(CHAIN_STORAGE_KEY);
  } catch (error) {
    chainQuiz.storageAvailable = false;
    return null;
  }
}

/**
 * Phân tích dữ liệu đã lưu. JSON hỏng không bị coi là mất localStorage.
 *
 * @param {string|null} raw
 * @returns {Object[]}
 */
function chainParseStoredAttempts(raw) {
  if (raw === null) {
    return [];
  }

  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    return [];
  }

  if (data === null || !Array.isArray(data.attempts)) {
    return [];
  }

  return chainSanitizeAttempts(data.attempts);
}

/**
 * Lọc dữ liệu đã lưu: chỉ giữ bản ghi hợp lệ và giới hạn số lượt.
 *
 * @param {Object[]} rawList
 * @returns {Object[]}
 */
function chainSanitizeAttempts(rawList) {
  const attempts = [];

  for (let index = 0; index < rawList.length; index += 1) {
    const item = rawList[index];
    if (item === null || typeof item !== "object") {
      continue;
    }

    const checkedAt = Number(item.checkedAt);
    const correct = Number(item.correct);
    const total = Number(item.total);

    if (!isFinite(checkedAt) || !isFinite(correct) || !isFinite(total)) {
      continue;
    }
    if (total <= 0 || correct < 0 || correct > total) {
      continue;
    }

    const errors = { formula: 0, condition: 0, balance: 0 };
    for (let groupIndex = 0; groupIndex < CHAIN_ERROR_GROUPS.length; groupIndex += 1) {
      const id = CHAIN_ERROR_GROUPS[groupIndex].id;
      const value = item.errors ? Number(item.errors[id]) : 0;
      errors[id] = isFinite(value) && value > 0 ? value : 0;
    }

    attempts.push({
      checkedAt: checkedAt,
      chainId: String(item.chainId || ""),
      chainTitle: String(item.chainTitle || ""),
      correct: correct,
      total: total,
      errors: errors
    });
  }

  return attempts.slice(-CHAIN_MAX_ATTEMPTS);
}

/**
 * Lưu một lượt luyện tập vào bộ nhớ trình duyệt.
 *
 * @param {Object} result
 */
function chainSaveAttempt(result) {
  const attempt = {
    checkedAt: result.checkedAt,
    chainId: result.chainId,
    chainTitle: result.chainTitle,
    correct: result.correct,
    total: result.total,
    errors: {
      formula: result.errors.formula,
      condition: result.errors.condition,
      balance: result.errors.balance
    }
  };

  chainQuiz.attempts.push(attempt);

  if (chainQuiz.attempts.length > CHAIN_MAX_ATTEMPTS) {
    chainQuiz.attempts.splice(0, chainQuiz.attempts.length - CHAIN_MAX_ATTEMPTS);
  }

  try {
    localStorage.setItem(
      CHAIN_STORAGE_KEY,
      JSON.stringify({ version: 1, attempts: chainQuiz.attempts })
    );
  } catch (error) {
    chainQuiz.storageAvailable = false;
  }
}

/**
 * Tính tổng hợp từ danh sách lượt luyện tập.
 *
 * @param {Object[]} attempts
 * @returns {Object}
 */
function chainSummarize(attempts) {
  const totals = { formula: 0, condition: 0, balance: 0 };
  let correctSum = 0;
  let totalSum = 0;

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];
    correctSum += attempt.correct;
    totalSum += attempt.total;

    for (let groupIndex = 0; groupIndex < CHAIN_ERROR_GROUPS.length; groupIndex += 1) {
      const id = CHAIN_ERROR_GROUPS[groupIndex].id;
      totals[id] += attempt.errors[id] || 0;
    }
  }

  let totalErrors = 0;

  for (let index = 0; index < CHAIN_ERROR_GROUPS.length; index += 1) {
    totalErrors += totals[CHAIN_ERROR_GROUPS[index].id];
  }

  return {
    count: attempts.length,
    correctSum: correctSum,
    totalSum: totalSum,
    percent: totalSum === 0 ? 0 : Math.round((correctSum / totalSum) * 100),
    totals: totals,
    totalErrors: totalErrors,
    leader: chainFindErrorLeader(totals)
  };
}

/**
 * Tìm nhóm lỗi xuất hiện nhiều nhất. Trả về null nếu chưa có lỗi nào.
 *
 * @param {Object} totals
 * @returns {Object|null}
 */
function chainFindErrorLeader(totals) {
  let leader = null;

  for (let index = 0; index < CHAIN_ERROR_GROUPS.length; index += 1) {
    const group = CHAIN_ERROR_GROUPS[index];

    if (leader === null || totals[group.id] > totals[leader.id]) {
      leader = group;
    }
  }

  if (leader !== null && totals[leader.id] === 0) {
    return null;
  }

  return leader;
}

/**
 * Viết câu tóm tắt phía trên bảng thống kê.
 *
 * @param {Object} summary
 * @returns {string}
 */
function chainSummaryText(summary) {
  if (summary.count === 0) {
    return "Chưa có dữ liệu luyện tập. Kết quả sẽ hiện ở đây sau lần kiểm tra đầu tiên.";
  }

  let text = "Đã luyện " + summary.count + " lượt · trung bình " + summary.percent + "% ô đúng";

  if (summary.leader !== null) {
    text += " · lỗi gặp nhiều nhất: " + summary.leader.label + ".";
  } else {
    text += " · chưa có lỗi nào.";
  }

  return text;
}

/**
 * Tạo bảng "Nhóm lỗi | Số lần | Tỉ lệ" từ số liệu tổng hợp.
 *
 * @param {Object} summary
 * @returns {HTMLTableElement}
 */
function chainCreateStatsTable(summary) {
  const table = document.createElement("table");
  table.className = "chain-stats-table";

  const caption = document.createElement("caption");
  caption.className = "chain-stats-caption";
  caption.textContent = "Số lần mắc lỗi theo nhóm";
  table.appendChild(caption);
  table.appendChild(chainCreateStatsHead());

  const tbody = document.createElement("tbody");

  for (let index = 0; index < CHAIN_ERROR_GROUPS.length; index += 1) {
    tbody.appendChild(chainCreateStatsRow(CHAIN_ERROR_GROUPS[index], summary));
  }

  table.appendChild(tbody);
  return table;
}

/**
 * Tạo dòng tiêu đề của bảng thống kê.
 *
 * @returns {HTMLTableSectionElement}
 */
function chainCreateStatsHead() {
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  const headers = ["Nhóm lỗi", "Số lần", "Tỉ lệ"];

  for (let index = 0; index < headers.length; index += 1) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = headers[index];
    headRow.appendChild(cell);
  }

  thead.appendChild(headRow);
  return thead;
}

/**
 * Tạo một dòng thống kê cho một nhóm lỗi.
 *
 * @param {Object} group
 * @param {Object} summary
 * @returns {HTMLTableRowElement}
 */
function chainCreateStatsRow(group, summary) {
  const count = summary.totals[group.id];
  const row = document.createElement("tr");
  const nameCell = document.createElement("th");
  nameCell.scope = "row";

  const name = document.createElement("span");
  name.className = "chain-error-name";
  name.textContent = group.label;

  const advice = document.createElement("span");
  advice.className = "chain-error-advice";
  advice.textContent = group.advice;

  nameCell.appendChild(name);
  nameCell.appendChild(advice);

  const countCell = document.createElement("td");
  countCell.textContent = String(count);

  const shareCell = document.createElement("td");
  shareCell.textContent =
    summary.totalErrors === 0 ? "—" : Math.round((count / summary.totalErrors) * 100) + "%";

  if (summary.leader !== null && summary.leader.id === group.id) {
    row.className = "is-top";
  }

  row.appendChild(nameCell);
  row.appendChild(countCell);
  row.appendChild(shareCell);
  return row;
}

/**
 * Vẽ lại bảng thống kê và trạng thái nút xuất CSV.
 */
function chainRenderStats() {
  const summary = chainSummarize(chainQuiz.attempts);
  const box = chainQuiz.elements.stats;

  box.innerHTML = "";
  chainQuiz.elements.statsSummary.textContent = chainSummaryText(summary);

  if (summary.count === 0) {
    const empty = document.createElement("p");
    empty.className = "chain-stats-empty";
    empty.textContent = "Bảng thống kê sẽ hiện sau lần kiểm tra đầu tiên.";
    box.appendChild(empty);
  } else {
    box.appendChild(chainCreateStatsTable(summary));
  }

  chainQuiz.elements.exportButton.disabled = summary.count === 0;
  chainQuiz.elements.storageNote.textContent = chainQuiz.storageAvailable
    ? "Kết quả được lưu bằng localStorage trên máy này và không gửi đi đâu."
    : "Trình duyệt đang chặn localStorage nên kết quả chỉ giữ trong phiên này.";
  chainQuiz.elements.storageNote.classList.toggle(
    "is-warning",
    !chainQuiz.storageAvailable
  );
}

/**
 * Định dạng thời điểm cho bảng và tệp CSV: "17/11/2026 18:05".
 *
 * @param {number} timestamp
 * @returns {string}
 */
function chainFormatDateTime(timestamp) {
  const date = new Date(timestamp);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return day + "/" + month + "/" + date.getFullYear() + " " + hours + ":" + minutes;
}

/**
 * Bọc một giá trị CSV nếu nó chứa dấu phẩy, ngoặc kép hoặc xuống dòng.
 *
 * @param {string|number} value
 * @returns {string}
 */
function chainEscapeCsv(value) {
  const text = String(value);

  if (/[",\n\r]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }

  return text;
}

/**
 * Tạo nội dung CSV từ lịch sử luyện tập.
 *
 * @param {Object[]} attempts
 * @returns {string}
 */
function chainBuildCsv(attempts) {
  const header = [
    "Thời điểm",
    "Chuỗi",
    "Số ô đúng",
    "Tổng số ô",
    "Tỉ lệ đúng (%)",
    "Sai công thức hóa học",
    "Thiếu/sai điều kiện phản ứng",
    "Viết đúng chất nhưng chưa cân bằng"
  ];
  const lines = [header.join(",")];

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];
    const percent =
      attempt.total === 0 ? 0 : Math.round((attempt.correct / attempt.total) * 100);
    const values = [
      chainFormatDateTime(attempt.checkedAt),
      attempt.chainTitle || attempt.chainId,
      attempt.correct,
      attempt.total,
      percent,
      attempt.errors.formula,
      attempt.errors.condition,
      attempt.errors.balance
    ];
    const cells = [];

    for (let valueIndex = 0; valueIndex < values.length; valueIndex += 1) {
      cells.push(chainEscapeCsv(values[valueIndex]));
    }

    lines.push(cells.join(","));
  }

  return lines.join("\r\n");
}

/**
 * Tạo dấu ngày cho tên tệp: "2026-11-17".
 *
 * @param {Date} date
 * @returns {string}
 */
function chainDateStamp(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return date.getFullYear() + "-" + month + "-" + day;
}

/**
 * Xử lý nút "Xuất kết quả luyện tập (.csv)".
 */
function chainDownloadCsv() {
  if (chainQuiz.attempts.length === 0) {
    return;
  }

  const csv = chainBuildCsv(chainQuiz.attempts);
  const filename = "luyen-tap-chuoi-phan-ung-" + chainDateStamp(new Date()) + ".csv";
  chainDownloadFile(filename, csv);
}

/**
 * Tải nội dung văn bản xuống máy dưới dạng tệp CSV có BOM để Excel đọc đúng tiếng Việt.
 *
 * @param {string} filename
 * @param {string} content
 */
function chainDownloadFile(filename, content) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * Xử lý nút "Kiểm tra bài làm": chấm, tô màu, hiện gợi ý, lưu thống kê.
 */
function chainHandleCheck() {
  chainClearMessage();

  const chain = chainActiveChain();
  if (chain === null) {
    chainShowMessage("Chưa tải được chuỗi phản ứng. Hãy tải lại trang.", "error");
    return;
  }

  const answers = chainReadAnswers(chain);
  if (chainCountFilled(answers) === 0) {
    chainShowMessage(
      "Hãy điền chất còn thiếu hoặc điều kiện trước khi kiểm tra.",
      "error"
    );
    return;
  }

  const result = chainGrade(chain, answers);
  chainQuiz.lastResult = result;
  chainApplyMarks(result);
  chainRenderResult(result);
  chainSaveAttempt(result);
  chainRenderStats();

  if (result.isPerfect) {
    chainShowMessage(
      "Chính xác toàn bộ mắt xích! Kết quả đã được lưu để thống kê.",
      "success"
    );
  }
}

/**
 * Đọc data/reactions.json, dựng các chuỗi và mở chuỗi đầu tiên.
 */
async function chainLoadData() {
  const status = chainQuiz.elements.loadStatus;

  try {
    const response = await fetch("data/reactions.json");
    if (!response.ok) {
      throw new Error("Không đọc được tệp dữ liệu.");
    }

    const data = await response.json();
    const reactions = Array.isArray(data.reactions) ? data.reactions : [];
    const rawChains = Array.isArray(data.chains) ? data.chains : [];
    const reactionsById = {};

    for (let index = 0; index < reactions.length; index += 1) {
      reactionsById[reactions[index].id] = reactions[index];
    }

    chainQuiz.reactionsById = reactionsById;
    chainQuiz.chains = chainPrepareChains(rawChains, reactionsById);

    if (chainQuiz.chains.length === 0) {
      throw new Error("Danh sách chuỗi phản ứng đang trống.");
    }

    chainRenderTabs();
    chainSelectChain(chainQuiz.chains[0].id);

    status.textContent =
      "Đã tải " + chainQuiz.chains.length + " chuỗi và " +
      reactions.length + " phản ứng từ data/reactions.json.";
    status.className = "lab-load-status is-ready";
  } catch (error) {
    status.textContent =
      "Không tải được dữ liệu. Hãy mở trang bằng máy chủ cục bộ (python3 -m http.server 8000).";
    status.className = "lab-load-status is-error";
    chainQuiz.elements.board.innerHTML =
      '<p class="chain-loading">Không có dữ liệu chuỗi phản ứng.</p>';
    chainShowMessage(
      "Không đọc được data/reactions.json. Trình duyệt chặn fetch() khi mở trực tiếp tệp HTML, hãy chạy trang qua HTTP.",
      "error"
    );
  }
}

/**
 * Gắn sự kiện cho nút chọn chuỗi, hai nút thao tác, nút xuất CSV và phím Enter.
 */
function chainBindEvents() {
  chainQuiz.elements.tabs.addEventListener("click", function (event) {
    const button = event.target.closest("button[data-chain]");
    if (button !== null) {
      chainSelectChain(button.getAttribute("data-chain"));
    }
  });

  chainQuiz.elements.checkButton.addEventListener("click", chainHandleCheck);

  chainQuiz.elements.resetButton.addEventListener("click", function () {
    chainResetChain();
    chainShowMessage(
      "Đã xóa bài làm của chuỗi này. Bảng thống kê vẫn giữ các lượt đã lưu.",
      "info"
    );
  });

  chainQuiz.elements.exportButton.addEventListener("click", chainDownloadCsv);

  const panel = document.getElementById("panel-chain");
  panel.addEventListener("keydown", function (event) {
    const isInput = event.target.matches("input[data-chain-field]");
    if (isInput && event.key === "Enter") {
      event.preventDefault();
      chainHandleCheck();
    }
  });
}

/**
 * Khởi động Mô-đun 3. Được gọi từ main.js sau khi DOM sẵn sàng.
 */
function setupChainQuiz() {
  if (!chainQuizMarkupReady()) {
    return;
  }

  chainQuiz.elements = chainCollectElements();
  chainQuiz.attempts = chainLoadAttempts();
  chainRenderStats();
  chainBindEvents();
  chainLoadData();
}

/**
 * Kiểm tra Tab 3 có đủ các phần tử cần dùng không.
 *
 * @returns {boolean}
 */
function chainQuizMarkupReady() {
  const required = [
    "chain-tabs",
    "chain-description",
    "chain-board",
    "chain-conditions",
    "chain-condition-grid",
    "chain-result",
    "chain-message",
    "chain-check-button",
    "chain-reset-button",
    "chain-load-status",
    "chain-stats",
    "chain-stats-summary",
    "chain-storage-note",
    "chain-export-button"
  ];

  for (let index = 0; index < required.length; index += 1) {
    if (document.getElementById(required[index]) === null) {
      return false;
    }
  }

  return true;
}

/**
 * Gom các phần tử của Tab 3 vào một object cho dễ truy cập.
 *
 * @returns {Object}
 */
function chainCollectElements() {
  return {
    tabs: document.getElementById("chain-tabs"),
    description: document.getElementById("chain-description"),
    board: document.getElementById("chain-board"),
    conditions: document.getElementById("chain-conditions"),
    conditionGrid: document.getElementById("chain-condition-grid"),
    result: document.getElementById("chain-result"),
    message: document.getElementById("chain-message"),
    checkButton: document.getElementById("chain-check-button"),
    resetButton: document.getElementById("chain-reset-button"),
    loadStatus: document.getElementById("chain-load-status"),
    stats: document.getElementById("chain-stats"),
    statsSummary: document.getElementById("chain-stats-summary"),
    storageNote: document.getElementById("chain-storage-note"),
    exportButton: document.getElementById("chain-export-button")
  };
}
