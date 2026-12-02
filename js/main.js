"use strict";

/**
 * Giữ tab đang chọn nằm trọn trong vùng nhìn thấy của thanh tab.
 * Trên điện thoại, thanh tab cuộn ngang nên cần xử lý thủ công.
 *
 * @param {HTMLButtonElement} tab - Tab vừa được kích hoạt.
 */
function keepTabVisible(tab) {
  const tabList = tab.closest('[role="tablist"]');
  if (!tabList) {
    return;
  }

  const tabRect = tab.getBoundingClientRect();
  const listRect = tabList.getBoundingClientRect();

  if (tabRect.left < listRect.left) {
    tabList.scrollLeft -= listRect.left - tabRect.left;
  } else if (tabRect.right > listRect.right) {
    tabList.scrollLeft += tabRect.right - listRect.right;
  }
}

/**
 * Kích hoạt một tab và hiển thị panel tương ứng.
 *
 * Cách hoạt động:
 * 1. Duyệt qua toàn bộ tab để bật/tắt class "is-active".
 * 2. Cập nhật aria-selected và tabindex để trình đọc màn hình hiểu đúng tab đang mở.
 * 3. Ẩn các panel không được chọn bằng thuộc tính hidden.
 *
 * @param {HTMLButtonElement[]} tabs - Danh sách nút tab.
 * @param {HTMLElement[]} panels - Danh sách panel tương ứng theo thứ tự.
 * @param {HTMLButtonElement} activeTab - Tab cần kích hoạt.
 * @param {boolean} moveFocus - Có chuyển focus bàn phím sang tab mới hay không.
 */
function activateTab(tabs, panels, activeTab, moveFocus) {
  for (let index = 0; index < tabs.length; index += 1) {
    const tab = tabs[index];
    const panel = panels[index];
    const isActive = tab === activeTab;

    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
    tab.tabIndex = isActive ? 0 : -1;

    if (panel) {
      panel.hidden = !isActive;
    }
  }

  keepTabVisible(activeTab);

  if (moveFocus) {
    activeTab.focus();
  }
}

/**
 * Gắn sự kiện chuyển tab bằng chuột và bàn phím.
 *
 * Hỗ trợ các phím:
 * - ArrowRight / ArrowLeft: chuyển sang tab kế tiếp hoặc trước đó.
 * - Home / End: nhảy về tab đầu tiên hoặc cuối cùng.
 */
function setupTabs() {
  const tabList = document.querySelector('[role="tablist"]');
  if (!tabList) {
    return;
  }

  const tabs = Array.from(tabList.querySelectorAll('[role="tab"]'));
  const panels = tabs.map(function (tab) {
    const panelId = tab.getAttribute("aria-controls");
    return panelId ? document.getElementById(panelId) : null;
  });

  for (let index = 0; index < tabs.length; index += 1) {
    const tab = tabs[index];

    tab.addEventListener("click", function () {
      activateTab(tabs, panels, tab, false);
    });

    tab.addEventListener("keydown", function (event) {
      let nextIndex = index;

      if (event.key === "ArrowRight") {
        nextIndex = (index + 1) % tabs.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (index - 1 + tabs.length) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      } else {
        return;
      }

      event.preventDefault();
      activateTab(tabs, panels, tabs[nextIndex], true);
    });
  }
}

/**
 * Hiển thị thông báo lỗi thân thiện ngay dưới ô nhập phương trình.
 *
 * @param {HTMLElement} messageBox
 * @param {string} message
 */
function showBalanceMessage(messageBox, message) {
  messageBox.textContent = message;
  messageBox.className = "form-message is-error";
  messageBox.hidden = false;
}

/**
 * Xóa thông báo lỗi đang hiển thị.
 *
 * @param {HTMLElement} messageBox
 */
function clearBalanceMessage(messageBox) {
  messageBox.textContent = "";
  messageBox.hidden = true;
}

/**
 * Đưa khung kết quả về trạng thái ban đầu.
 *
 * @param {HTMLElement} resultBox
 */
function resetBalanceResult(resultBox) {
  resultBox.className = "result-empty";
  resultBox.innerHTML =
    "<p>Chưa có kết quả</p>" +
    '<p class="muted">Phương trình cân bằng sẽ hiển thị tại đây.</p>';
}

/**
 * Hiển thị phương trình đã cân bằng và bảng kiểm tra bảo toàn nguyên tố.
 *
 * @param {HTMLElement} resultBox
 * @param {Object} result - Kết quả trả về từ balanceEquation().
 */
function renderBalanceResult(resultBox, result) {
  const rows = [];

  for (let index = 0; index < result.steps.length; index += 1) {
    const step = result.steps[index];
    rows.push(
      "<tr>" +
        "<td>" + step.element +
          ' <span class="balance-equal" title="Cân bằng">✓</span>' +
        "</td>" +
        "<td>" + step.leftHtml + "</td>" +
        "<td>" + step.rightHtml + "</td>" +
      "</tr>"
    );
  }

  resultBox.className = "result-content";
  resultBox.innerHTML =
    '<div class="result-status">Đã cân bằng</div>' +
    '<div class="result-equation">' + result.equationHtml + "</div>" +
    '<p class="result-note">Hệ số theo thứ tự: <strong>' +
      result.coefficientSummary +
    "</strong></p>" +
    '<div class="result-table-wrap">' +
      '<table class="balance-table">' +
        "<caption>Kiểm tra bảo toàn nguyên tố</caption>" +
        "<thead><tr>" +
          "<th>Nguyên tố</th><th>Vế trái</th><th>Vế phải</th>" +
        "</tr></thead>" +
        "<tbody>" + rows.join("") + "</tbody>" +
      "</table>" +
    "</div>" +
    '<p class="result-method">Cách giải: lập hệ phương trình theo từng nguyên tố, ' +
      "khử Gauss-Jordan trên phân số, nhân với BCNN các mẫu số rồi chia ƯCLN " +
      "để thu được hệ số nguyên tối giản.</p>";
}

/**
 * Đọc phương trình, gọi bộ cân bằng và cập nhật giao diện.
 *
 * @param {HTMLTextAreaElement} input
 * @param {HTMLElement} messageBox
 * @param {HTMLElement} resultBox
 */
function runBalance(input, messageBox, resultBox) {
  clearBalanceMessage(messageBox);

  const equationText = input.value.trim();
  if (equationText === "") {
    resetBalanceResult(resultBox);
    showBalanceMessage(messageBox, "Vui lòng nhập một phương trình hóa học trước khi cân bằng.");
    input.focus();
    return;
  }

  try {
    const result = balanceEquation(equationText);
    renderBalanceResult(resultBox, result);
  } catch (error) {
    resetBalanceResult(resultBox);
    const message = error instanceof Error
      ? error.message
      : "Không thể cân bằng phương trình này.";
    showBalanceMessage(messageBox, message);
  }
}

/**
 * Gắn sự kiện cho Module 1: nút cân bằng, nút xóa, các ví dụ nhanh
 * và tổ hợp phím Ctrl/Cmd + Enter trong ô nhập.
 */
function setupBalancer() {
  const input = document.getElementById("equation-input");
  const balanceButton = document.getElementById("balance-button");
  const clearButton = document.getElementById("clear-button");
  const messageBox = document.getElementById("balance-message");
  const resultBox = document.getElementById("balance-result");

  if (!input || !balanceButton || !messageBox || !resultBox) {
    return;
  }

  balanceButton.addEventListener("click", function () {
    runBalance(input, messageBox, resultBox);
  });

  if (clearButton) {
    clearButton.addEventListener("click", function () {
      input.value = "";
      clearBalanceMessage(messageBox);
      resetBalanceResult(resultBox);
      input.focus();
    });
  }

  const exampleButtons = document.querySelectorAll("#panel-balancer [data-equation]");
  for (let index = 0; index < exampleButtons.length; index += 1) {
    const button = exampleButtons[index];
    button.addEventListener("click", function () {
      input.value = button.getAttribute("data-equation") || "";
      runBalance(input, messageBox, resultBox);
    });
  }

  input.addEventListener("keydown", function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      runBalance(input, messageBox, resultBox);
    }
  });
}

document.addEventListener("DOMContentLoaded", function () {
  setupTabs();
  setupBalancer();
  setupVirtualLab();
  setupChainQuiz();
  window.__questSetupCalled = true;
  if (typeof setupQuest === "function") {
    setupQuest();
  }
});
