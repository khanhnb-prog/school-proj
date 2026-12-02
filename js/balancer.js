"use strict";

/**
 * Tìm ước chung lớn nhất của hai số nguyên bằng thuật toán Euclid.
 * Ví dụ: ƯCLN(18, 24) = 6.
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function greatestCommonDivisor(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);

  while (y !== 0) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }

  return x;
}

/**
 * Tìm bội chung nhỏ nhất của hai số nguyên.
 * Dùng công thức BCNN(a, b) = |a / ƯCLN(a, b) * b|.
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function leastCommonMultiple(a, b) {
  if (a === 0 || b === 0) {
    return 0;
  }

  return Math.abs((a / greatestCommonDivisor(a, b)) * b);
}

/**
 * Lớp phân số tối giản, tránh hoàn toàn sai số của số thực.
 * Tử số và mẫu số luôn được rút gọn bằng ƯCLN sau mỗi phép tính.
 */
class Fraction {
  constructor(numerator, denominator) {
    const safeDenominator = denominator === undefined ? 1 : denominator;
    if (safeDenominator === 0) {
      throw new Error("Không thể chia cho 0.");
    }

    const sign = safeDenominator < 0 ? -1 : 1;
    const divisor = greatestCommonDivisor(numerator, safeDenominator);
    this.numerator = (sign * numerator) / divisor;
    this.denominator = Math.abs(safeDenominator) / divisor;
  }

  add(other) {
    const common = leastCommonMultiple(this.denominator, other.denominator);
    const left = this.numerator * (common / this.denominator);
    const right = other.numerator * (common / other.denominator);
    return new Fraction(left + right, common);
  }

  subtract(other) {
    return this.add(other.negate());
  }

  multiply(other) {
    return new Fraction(
      this.numerator * other.numerator,
      this.denominator * other.denominator
    );
  }

  divide(other) {
    if (other.isZero()) {
      throw new Error("Không thể chia cho phân số 0.");
    }

    return new Fraction(
      this.numerator * other.denominator,
      this.denominator * other.numerator
    );
  }

  negate() {
    return new Fraction(-this.numerator, this.denominator);
  }

  isZero() {
    return this.numerator === 0;
  }

  isPositive() {
    return this.numerator > 0;
  }

  isNegative() {
    return this.numerator < 0;
  }
}

/**
 * Tách chuỗi phương trình thành hai vế.
 * Chấp nhận các dấu: ->, =>, → và =.
 *
 * @param {string} equationText
 * @returns {{leftText: string, rightText: string}}
 */
function splitEquation(equationText) {
  const text = String(equationText).trim();
  if (text === "") {
    throw new Error("Vui lòng nhập phương trình hóa học.");
  }

  const parts = text.split(/\s*(?:->|=>|→|=)\s*/);
  if (parts.length === 1) {
    throw new Error("Thiếu dấu mũi tên. Hãy dùng \"->\", \"→\" hoặc \"=\" giữa hai vế.");
  }

  if (parts.length > 2) {
    throw new Error("Phương trình chỉ được có một dấu mũi tên giữa hai vế.");
  }

  return { leftText: parts[0], rightText: parts[1] };
}

/**
 * Tách một vế thành danh sách các chất, ngăn cách bởi dấu "+".
 *
 * @param {string} sideText
 * @param {string} sideName - "trái" hoặc "phải", dùng trong thông báo lỗi.
 * @returns {string[]}
 */
function splitSide(sideText, sideName) {
  const terms = sideText.split("+");
  const result = [];

  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index].trim();
    if (term === "") {
      throw new Error("Vế " + sideName + " có dấu \"+\" thừa hoặc bị thiếu chất.");
    }
    result.push(term);
  }

  return result;
}

/**
 * Bỏ hệ số do người dùng gõ ở đầu mỗi chất.
 * Ví dụ: "2H2O" -> "H2O". Hệ số sẽ được chương trình tự tính lại.
 *
 * @param {string} term
 * @returns {string}
 */
function extractFormula(term) {
  const match = term.match(/^(\d+)\s*(.+)$/);
  if (match === null) {
    return term;
  }

  if (Number(match[1]) <= 0) {
    throw new Error("Hệ số \"" + match[1] + "\" phải lớn hơn 0.");
  }

  return match[2].trim();
}

/**
 * Phân tích danh sách chất của một vế thành công thức và số nguyên tử.
 *
 * @param {string[]} terms
 * @param {string} sideName
 * @returns {{formula: string, counts: Object}[]}
 */
function parseSpeciesList(terms, sideName) {
  const species = [];

  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index];
    const formula = extractFormula(term);

    try {
      species.push({ formula: formula, counts: parseFormula(formula) });
    } catch (error) {
      throw new Error(
        "Không đọc được \"" + term + "\" ở vế " + sideName + ": " + error.message
      );
    }
  }

  return species;
}

/**
 * Thu thập tất cả nguyên tố xuất hiện trong phương trình, theo thứ tự xuất hiện.
 *
 * @param {{counts: Object}[]} speciesList
 * @returns {string[]}
 */
function collectElements(speciesList) {
  const elements = [];

  for (let index = 0; index < speciesList.length; index += 1) {
    const keys = Object.keys(speciesList[index].counts);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      if (elements.indexOf(keys[keyIndex]) === -1) {
        elements.push(keys[keyIndex]);
      }
    }
  }

  return elements;
}

/**
 * Kiểm tra mỗi nguyên tố phải có mặt ở cả hai vế.
 * Nếu thiếu, báo lỗi thân thiện thay vì để thuật toán trả về hệ số vô nghĩa.
 *
 * @param {{counts: Object}[]} leftSpecies
 * @param {{counts: Object}[]} rightSpecies
 */
function checkMissingElements(leftSpecies, rightSpecies) {
  const leftElements = collectElements(leftSpecies);
  const rightElements = collectElements(rightSpecies);
  const missingOnRight = [];
  const missingOnLeft = [];

  for (let index = 0; index < leftElements.length; index += 1) {
    if (rightElements.indexOf(leftElements[index]) === -1) {
      missingOnRight.push(leftElements[index]);
    }
  }

  for (let index = 0; index < rightElements.length; index += 1) {
    if (leftElements.indexOf(rightElements[index]) === -1) {
      missingOnLeft.push(rightElements[index]);
    }
  }

  if (missingOnRight.length === 0 && missingOnLeft.length === 0) {
    return;
  }

  const details = [];
  if (missingOnRight.length > 0) {
    details.push(
      "Nguyên tố " + missingOnRight.join(", ") + " có ở vế trái nhưng không có ở vế phải."
    );
  }
  if (missingOnLeft.length > 0) {
    details.push(
      "Nguyên tố " + missingOnLeft.join(", ") + " có ở vế phải nhưng không có ở vế trái."
    );
  }

  throw new Error(
    "Không thể cân bằng vì mỗi nguyên tố phải xuất hiện ở cả hai vế. " + details.join(" ")
  );
}

/**
 * Lập ma trận bảo toàn nguyên tố.
 * Mỗi hàng là một nguyên tố, mỗi cột là một chất.
 * Chất tham gia mang dấu dương, sản phẩm mang dấu âm.
 *
 * @param {{counts: Object}[]} leftSpecies
 * @param {{counts: Object}[]} rightSpecies
 * @param {string[]} elements
 * @returns {{matrix: Fraction[][], species: Object[]}}
 */
function buildMatrix(leftSpecies, rightSpecies, elements) {
  const matrix = [];
  const species = leftSpecies.concat(rightSpecies);

  for (let rowIndex = 0; rowIndex < elements.length; rowIndex += 1) {
    const element = elements[rowIndex];
    const row = [];

    for (let index = 0; index < leftSpecies.length; index += 1) {
      row.push(new Fraction(leftSpecies[index].counts[element] || 0));
    }

    for (let index = 0; index < rightSpecies.length; index += 1) {
      const atoms = rightSpecies[index].counts[element] || 0;
      row.push(new Fraction(-atoms));
    }

    matrix.push(row);
  }

  return { matrix: matrix, species: species };
}

/**
 * Tìm hàng có phần tử khác 0 ở cột đang xét, bắt đầu từ startRow.
 * Trả về -1 nếu cả cột đã bằng 0 (cột tự do, không có phần tử trụ).
 *
 * @param {Fraction[][]} matrix
 * @param {number} startRow
 * @param {number} column
 * @returns {number}
 */
function findPivotRow(matrix, startRow, column) {
  for (let row = startRow; row < matrix.length; row += 1) {
    if (!matrix[row][column].isZero()) {
      return row;
    }
  }

  return -1;
}

/**
 * Hoán đổi hai hàng của ma trận.
 * Cần thiết để đưa phần tử trụ về đúng hàng trước khi khử.
 *
 * @param {Fraction[][]} matrix
 * @param {number} rowA
 * @param {number} rowB
 */
function swapRows(matrix, rowA, rowB) {
  if (rowA === rowB) {
    return;
  }

  const temporary = matrix[rowA];
  matrix[rowA] = matrix[rowB];
  matrix[rowB] = temporary;
}

/**
 * Chia cả hàng cho phần tử trụ để phần tử trụ trở thành 1.
 *
 * @param {Fraction[][]} matrix
 * @param {number} rowIndex
 * @param {number} columnCount
 * @param {Fraction} pivot
 */
function normalizeRow(matrix, rowIndex, columnCount, pivot) {
  for (let column = 0; column < columnCount; column += 1) {
    matrix[rowIndex][column] = matrix[rowIndex][column].divide(pivot);
  }
}

/**
 * Khử cột đang xét ở mọi hàng khác hàng trụ.
 * Mỗi hàng được trừ đi (hệ số của hàng đó) × (hàng trụ) nên cột chỉ còn lại số 1.
 *
 * @param {Fraction[][]} matrix
 * @param {number} pivotRow
 * @param {number} column
 * @param {number} columnCount
 */
function eliminateColumn(matrix, pivotRow, column, columnCount) {
  for (let row = 0; row < matrix.length; row += 1) {
    if (row === pivotRow) {
      continue;
    }

    const factor = matrix[row][column];
    if (factor.isZero()) {
      continue;
    }

    for (let currentColumn = 0; currentColumn < columnCount; currentColumn += 1) {
      matrix[row][currentColumn] = matrix[row][currentColumn].subtract(
        factor.multiply(matrix[pivotRow][currentColumn])
      );
    }
  }
}

/**
 * Khử Gauss-Jordan trên ma trận phân số.
 * Mục tiêu: đưa ma trận về dạng bậc thang rút gọn để tìm nghiệm của hệ thuần nhất.
 *
 * Cách hoạt động: duyệt từng cột, chọn một hàng có phần tử khác 0 làm trụ,
 * hoán đổi hàng đó lên đúng vị trí, chia cả hàng cho trụ rồi khử các hàng còn lại.
 * Cột không tìm được trụ là cột tự do, tương ứng với một ẩn tự chọn.
 *
 * @param {Fraction[][]} matrix
 * @param {number} columnCount
 * @returns {number[]} Danh sách cột chứa phần tử trụ (pivot).
 */
function gaussJordan(matrix, columnCount) {
  const pivotColumns = [];
  let pivotRow = 0;

  for (let column = 0; column < columnCount && pivotRow < matrix.length; column += 1) {
    const selectedRow = findPivotRow(matrix, pivotRow, column);
    if (selectedRow === -1) {
      continue;
    }

    swapRows(matrix, pivotRow, selectedRow);
    normalizeRow(matrix, pivotRow, columnCount, matrix[pivotRow][column]);
    eliminateColumn(matrix, pivotRow, column, columnCount);

    pivotColumns.push(column);
    pivotRow += 1;
  }

  return pivotColumns;
}

/**
 * Tạo các vector cơ sở của không gian nghiệm từ ma trận đã khử Gauss-Jordan.
 * Mỗi cột không phải cột trụ (cột tự do) sẽ tạo ra một vector.
 *
 * @param {Fraction[][]} matrix
 * @param {number[]} pivotColumns
 * @param {number} columnCount
 * @returns {Fraction[][]}
 */
function buildNullspaceBasis(matrix, pivotColumns, columnCount) {
  const freeColumns = [];
  const basis = [];

  for (let column = 0; column < columnCount; column += 1) {
    if (pivotColumns.indexOf(column) === -1) {
      freeColumns.push(column);
    }
  }

  for (let index = 0; index < freeColumns.length; index += 1) {
    const freeColumn = freeColumns[index];
    const vector = [];

    for (let column = 0; column < columnCount; column += 1) {
      vector.push(new Fraction(0));
    }
    vector[freeColumn] = new Fraction(1);

    for (let row = 0; row < pivotColumns.length; row += 1) {
      const pivotColumn = pivotColumns[row];
      vector[pivotColumn] = matrix[row][freeColumn].negate();
    }

    basis.push(vector);
  }

  return basis;
}

/**
 * Chọn một vector nghiệm có tất cả hệ số cùng dấu dương.
 * Nếu vector toàn âm thì đổi dấu; nếu vừa âm vừa dương thì bỏ qua.
 *
 * @param {Fraction[][]} basis
 * @returns {Fraction[]|null}
 */
function findPositiveVector(basis) {
  for (let index = 0; index < basis.length; index += 1) {
    const vector = basis[index];
    let hasPositive = false;
    let hasNegative = false;
    let hasZero = false;

    for (let valueIndex = 0; valueIndex < vector.length; valueIndex += 1) {
      if (vector[valueIndex].isZero()) {
        hasZero = true;
      } else if (vector[valueIndex].isPositive()) {
        hasPositive = true;
      } else {
        hasNegative = true;
      }
    }

    if (hasZero || (hasPositive && hasNegative)) {
      continue;
    }

    if (hasNegative) {
      for (let valueIndex = 0; valueIndex < vector.length; valueIndex += 1) {
        vector[valueIndex] = vector[valueIndex].negate();
      }
    }

    return vector;
  }

  return null;
}

/**
 * Chuyển vector phân số thành bộ số nguyên dương nhỏ nhất.
 * Nhân tất cả với BCNN các mẫu số, sau đó chia tất cả cho ƯCLN các tử số.
 *
 * @param {Fraction[]} vector
 * @returns {number[]}
 */
function vectorToSmallestIntegers(vector) {
  let commonDenominator = 1;
  let commonDivisor = 0;
  const integers = [];

  for (let index = 0; index < vector.length; index += 1) {
    commonDenominator = leastCommonMultiple(commonDenominator, vector[index].denominator);
  }

  for (let index = 0; index < vector.length; index += 1) {
    const value = vector[index].numerator * (commonDenominator / vector[index].denominator);
    integers.push(value);
    commonDivisor = greatestCommonDivisor(commonDivisor, Math.abs(value));
  }

  if (commonDivisor === 0) {
    throw new Error("Không tìm được bộ hệ số khác 0.");
  }

  for (let index = 0; index < integers.length; index += 1) {
    integers[index] = integers[index] / commonDivisor;
  }

  return integers;
}

/**
 * Chuyển công thức ASCII thành HTML có chỉ số dưới.
 * Ví dụ: "Fe2(SO4)3" -> "Fe<sub>2</sub>(SO<sub>4</sub>)<sub>3</sub>".
 *
 * @param {string} formula
 * @returns {string}
 */
function formulaToHtml(formula) {
  return formula.replace(/([A-Za-z)])(\d+)/g, "$1<sub>$2</sub>");
}

/**
 * Tính đóng góp của từng chất vào tổng số nguyên tử của một nguyên tố.
 *
 * @param {{formula: string, coefficient: number, counts: Object}[]} speciesList
 * @param {string} element
 * @returns {{parts: Object[], total: number}}
 */
function collectContributions(speciesList, element) {
  const parts = [];
  let total = 0;

  for (let index = 0; index < speciesList.length; index += 1) {
    const species = speciesList[index];
    const atoms = species.counts[element] || 0;
    if (atoms === 0) {
      continue;
    }

    const contribution = species.coefficient * atoms;
    total += contribution;
    parts.push({
      formula: species.formula,
      coefficient: species.coefficient,
      atoms: atoms,
      contribution: contribution
    });
  }

  return { parts: parts, total: total };
}

/**
 * Tạo chuỗi HTML giải thích một vế, ví dụ: "2×1 (Fe) + 6×1 (H2SO4) = 8".
 *
 * @param {Object[]} parts
 * @param {number} total
 * @returns {string}
 */
function buildContributionHtml(parts, total) {
  if (parts.length === 0) {
    return "0";
  }

  const pieces = [];
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    pieces.push(
      part.coefficient + "×" + part.atoms + " (" + formulaToHtml(part.formula) + ")"
    );
  }

  return pieces.join(" + ") + " = <strong>" + total + "</strong>";
}

/**
 * Kiểm tra bảo toàn cho từng nguyên tố và tạo dữ liệu cho bảng giải thích.
 *
 * @param {Object[]} leftSpecies
 * @param {Object[]} rightSpecies
 * @param {string[]} elements
 * @returns {Object[]}
 */
function buildElementSteps(leftSpecies, rightSpecies, elements) {
  const steps = [];

  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    const left = collectContributions(leftSpecies, element);
    const right = collectContributions(rightSpecies, element);

    if (left.total !== right.total) {
      throw new Error(
        "Không thể cân bằng nguyên tố " + element + ": hai vế có số nguyên tử khác nhau."
      );
    }

    steps.push({
      element: element,
      leftTotal: left.total,
      rightTotal: right.total,
      leftHtml: buildContributionHtml(left.parts, left.total),
      rightHtml: buildContributionHtml(right.parts, right.total)
    });
  }

  return steps;
}

/**
 * Tạo chuỗi phương trình dạng HTML, có chỉ số dưới và bỏ hệ số 1.
 *
 * @param {Object[]} speciesList
 * @returns {string}
 */
function buildSpeciesHtml(speciesList) {
  const terms = [];

  for (let index = 0; index < speciesList.length; index += 1) {
    const species = speciesList[index];
    const coefficient = species.coefficient === 1 ? "" : String(species.coefficient);
    terms.push(coefficient + formulaToHtml(species.formula));
  }

  return terms.join(" + ");
}

/**
 * Tạo chuỗi phương trình dạng văn bản thuần (không có HTML).
 *
 * @param {Object[]} speciesList
 * @returns {string}
 */
function buildSpeciesText(speciesList) {
  const terms = [];

  for (let index = 0; index < speciesList.length; index += 1) {
    const species = speciesList[index];
    const coefficient = species.coefficient === 1 ? "" : String(species.coefficient);
    terms.push(coefficient + species.formula);
  }

  return terms.join(" + ");
}

/**
 * Giải hệ phương trình bảo toàn nguyên tố để tìm bộ hệ số.
 * Gồm: lập ma trận, khử Gauss-Jordan, lấy vector nghiệm dương,
 * rồi quy về bộ số nguyên dương nhỏ nhất.
 *
 * @param {Object[]} leftSpecies
 * @param {Object[]} rightSpecies
 * @param {string[]} elements
 * @returns {number[]}
 */
function solveCoefficients(leftSpecies, rightSpecies, elements) {
  const matrixInfo = buildMatrix(leftSpecies, rightSpecies, elements);
  const columnCount = matrixInfo.species.length;
  const pivotColumns = gaussJordan(matrixInfo.matrix, columnCount);
  const basis = buildNullspaceBasis(matrixInfo.matrix, pivotColumns, columnCount);
  const positiveVector = findPositiveVector(basis);

  if (positiveVector === null) {
    throw new Error(
      "Không tìm được bộ hệ số nguyên dương. Phương trình có thể có nhiều cách cân bằng " +
        "hoặc thiếu dữ liệu. Hãy kiểm tra lại công thức và tách thành từng phản ứng riêng."
    );
  }

  const coefficients = vectorToSmallestIntegers(positiveVector);
  for (let index = 0; index < coefficients.length; index += 1) {
    if (coefficients[index] <= 0) {
      throw new Error("Không tìm được bộ hệ số nguyên dương cho phương trình này.");
    }
  }

  return coefficients;
}

/**
 * Gán hệ số vừa giải được vào từng chất.
 * Các chất ở vế trái đứng trước, sản phẩm ở vế phải đứng sau trong mảng hệ số.
 *
 * @param {Object[]} leftSpecies
 * @param {Object[]} rightSpecies
 * @param {number[]} coefficients
 */
function assignCoefficients(leftSpecies, rightSpecies, coefficients) {
  for (let index = 0; index < leftSpecies.length; index += 1) {
    leftSpecies[index].coefficient = coefficients[index];
  }

  for (let index = 0; index < rightSpecies.length; index += 1) {
    rightSpecies[index].coefficient = coefficients[leftSpecies.length + index];
  }
}

/**
 * Cân bằng một phương trình hóa học.
 *
 * Quy trình:
 * 1. Tách hai vế và phân tích từng công thức.
 * 2. Kiểm tra mỗi nguyên tố có mặt ở cả hai vế.
 * 3. Giải hệ bảo toàn nguyên tố bằng Gauss-Jordan trên phân số.
 * 4. Gán hệ số và kiểm tra lại từng nguyên tố để tạo bảng giải thích.
 *
 * @param {string} equationText - Ví dụ: "Fe + O2 -> Fe3O4".
 * @returns {Object} Kết quả gồm phương trình HTML, hệ số và bảng giải thích.
 */
function balanceEquation(equationText) {
  const sides = splitEquation(equationText);
  const leftTerms = splitSide(sides.leftText, "trái");
  const rightTerms = splitSide(sides.rightText, "phải");
  const leftSpecies = parseSpeciesList(leftTerms, "trái");
  const rightSpecies = parseSpeciesList(rightTerms, "phải");

  checkMissingElements(leftSpecies, rightSpecies);

  const elements = collectElements(leftSpecies.concat(rightSpecies));
  const coefficients = solveCoefficients(leftSpecies, rightSpecies, elements);

  assignCoefficients(leftSpecies, rightSpecies, coefficients);
  const steps = buildElementSteps(leftSpecies, rightSpecies, elements);

  return {
    left: leftSpecies,
    right: rightSpecies,
    coefficients: coefficients,
    coefficientSummary: coefficients.join(" : "),
    equationText: buildSpeciesText(leftSpecies) + " → " + buildSpeciesText(rightSpecies),
    equationHtml: buildSpeciesHtml(leftSpecies) + " → " + buildSpeciesHtml(rightSpecies),
    steps: steps
  };
}
