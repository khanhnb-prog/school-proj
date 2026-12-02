"use strict";

/**
 * Đọc chỉ số (số nguyên) bắt đầu từ vị trí startIndex.
 * Nếu không có chữ số nào, trả về 1 — ví dụ "H2O" thì H có chỉ số ngầm hiểu là 1.
 *
 * @param {string} text - Công thức đang phân tích.
 * @param {number} startIndex - Vị trí bắt đầu đọc.
 * @returns {{value: number, nextIndex: number}}
 */
function readSubscript(text, startIndex) {
  let index = startIndex;
  let digits = "";

  while (index < text.length) {
    const character = text[index];
    if (character < "0" || character > "9") {
      break;
    }
    digits += character;
    index += 1;
  }

  if (digits === "") {
    return { value: 1, nextIndex: index };
  }

  const value = Number(digits);
  if (value <= 0) {
    throw new Error("Chỉ số trong công thức phải là số nguyên dương.");
  }

  return { value: value, nextIndex: index };
}

/**
 * Đọc ký hiệu nguyên tố tại startIndex.
 * Ký hiệu gồm một chữ in hoa và các chữ thường đi liền, ví dụ Fe, Cl, Na.
 *
 * @param {string} text - Công thức đang phân tích.
 * @param {number} startIndex - Vị trí bắt đầu đọc.
 * @returns {{symbol: string, nextIndex: number}}
 */
function readElementSymbol(text, startIndex) {
  let index = startIndex;
  let symbol = text[index];
  index += 1;

  while (index < text.length) {
    const character = text[index];
    if (character < "a" || character > "z") {
      break;
    }
    symbol += character;
    index += 1;
  }

  return { symbol: symbol, nextIndex: index };
}

/**
 * Cộng số nguyên tử của một nhóm vào object đích.
 * multiplier là chỉ số sau dấu ngoặc: "(OH)2" sẽ nhân đôi O và H.
 *
 * @param {Object} target - Object đang giữ số nguyên tử.
 * @param {Object} source - Object của nhóm cần cộng vào.
 * @param {number} multiplier - Hệ số nhân của nhóm.
 */
function addCounts(target, source, multiplier) {
  const elements = Object.keys(source);

  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    const current = target[element] || 0;
    target[element] = current + source[element] * multiplier;
  }
}

/**
 * Xử lý khi gặp dấu ")".
 * Lấy nhóm gần nhất ra khỏi ngăn xếp, nhân với chỉ số phía sau rồi cộng vào nhóm cha.
 *
 * @param {string} text - Công thức đang phân tích.
 * @param {number} closeIndex - Vị trí dấu ")".
 * @param {Object[]} stack - Ngăn xếp các nhóm nguyên tử.
 * @returns {number} Vị trí tiếp theo cần đọc.
 */
function closeGroup(text, closeIndex, stack) {
  if (stack.length === 1) {
    throw new Error("Công thức \"" + text + "\" có dấu \")\" thừa.");
  }

  const group = stack.pop();
  if (Object.keys(group).length === 0) {
    throw new Error("Nhóm trong ngoặc của công thức \"" + text + "\" không có nguyên tố nào.");
  }

  const subscript = readSubscript(text, closeIndex + 1);
  addCounts(stack[stack.length - 1], group, subscript.value);

  return subscript.nextIndex;
}

/**
 * Phân tích một công thức hóa học thành object đếm số nguyên tử từng nguyên tố.
 *
 * Cách hoạt động:
 * 1. Dùng ngăn xếp (stack) các object. Phần tử đầu tiên là nhóm gốc của cả công thức.
 * 2. Khi gặp "(": mở một nhóm mới bằng cách đẩy object rỗng vào ngăn xếp.
 * 3. Khi gặp ")": lấy nhóm trên cùng ra, nhân với chỉ số phía sau rồi cộng vào nhóm cha.
 * 4. Khi gặp chữ in hoa: đọc ký hiệu nguyên tố, đọc chỉ số phía sau rồi cộng vào nhóm hiện tại.
 *
 * Ví dụ: Fe2(SO4)3 -> { Fe: 2, S: 3, O: 12 }
 *
 * @param {string} formula - Công thức hóa học, ví dụ "Ca(OH)2".
 * @returns {Object} Object dạng { tenNguyenTo: soNguyenTu }.
 */
function parseFormula(formula) {
  const text = String(formula).trim();
  if (text === "") {
    throw new Error("Công thức hóa học không được để trống.");
  }

  const stack = [{}];
  let index = 0;

  while (index < text.length) {
    const character = text[index];

    if (character === "(") {
      stack.push({});
      index += 1;
      continue;
    }

    if (character === ")") {
      index = closeGroup(text, index, stack);
      continue;
    }

    if (character >= "A" && character <= "Z") {
      const element = readElementSymbol(text, index);
      const subscript = readSubscript(text, element.nextIndex);
      addCounts(stack[stack.length - 1], { [element.symbol]: 1 }, subscript.value);
      index = subscript.nextIndex;
      continue;
    }

    throw new Error(
      "Công thức \"" + text + "\" chứa ký tự \"" + character + "\" không hợp lệ."
    );
  }

  if (stack.length > 1) {
    throw new Error("Công thức \"" + text + "\" thiếu dấu \")\".");
  }

  return stack[0];
}
