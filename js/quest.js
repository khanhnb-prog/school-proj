"use strict";

/* =========================================================
   Mô-đun 04: Quest, tài khoản (khách / liên kết Gmail) và
   Bảng xếp hạng có bộ lọc. Dữ liệu lưu localStorage (offline).
   ========================================================= */

const QUEST_STORAGE_KEY = "hoaHocThcs.quest.v1";
const QUEST_LEADERBOARD_KEY = "hoaHocThcs.leaderboard.v1";

const questState = {
  account: { mode: "guest", name: "Khách", email: null },
  quests: [
    { id: "q-balance", title: "Cân bằng 3 phương trình", category: "balancer", points: 30 },
    { id: "q-lab", title: "Thực hiện 3 thí nghiệm ảo", category: "lab", points: 30 },
    { id: "q-chain", title: "Hoàn thành 1 chuỗi phản ứng", category: "chain", points: 40 },
    { id: "q-mass", title: "Lấy đúng khối lượng chất", category: "mass", points: 20 }
  ],
  scores: {},
  leaderboard: []
};

function questLoad() {
  try {
    const raw = localStorage.getItem(QUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.account) {
        questState.account = parsed.account;
      }
      if (parsed && parsed.scores) {
        questState.scores = parsed.scores;
      }
    }
  } catch (error) {
    questState.scores = {};
  }

  try {
    const rawLb = localStorage.getItem(QUEST_LEADERBOARD_KEY);
    if (rawLb) {
      const parsedLb = JSON.parse(rawLb);
      if (Array.isArray(parsedLb)) {
        questState.leaderboard = parsedLb;
      }
    }
  } catch (error) {
    questState.leaderboard = [];
  }
}

function questSave() {
  const payload = { account: questState.account, scores: questState.scores };
  localStorage.setItem(QUEST_STORAGE_KEY, JSON.stringify(payload));
  localStorage.setItem(QUEST_LEADERBOARD_KEY, JSON.stringify(questState.leaderboard));
}

function questRenderAccount() {
  const status = document.getElementById("quest-account-status");
  if (!status) {
    return;
  }
  if (questState.account.mode === "gmail" && questState.account.email) {
    status.textContent =
      "Đã liên kết Gmail: " + questState.account.email +
      " (điểm được ghi nhận vào bảng xếp hạng).";
  } else {
    status.textContent =
      "Chế độ khách: " + questState.account.name +
      ". Liên kết Gmail để lưu kỷ lục.";
  }
}

function questRenderQuests() {
  const box = document.getElementById("quest-list");
  if (!box) {
    return;
  }
  box.innerHTML = "";

  for (let index = 0; index < questState.quests.length; index += 1) {
    const quest = questState.quests[index];
    const done = Boolean(questState.scores[quest.id]);

    const item = document.createElement("div");
    item.className = "quest-item";

    const title = document.createElement("strong");
    title.textContent = quest.title;
    const meta = document.createElement("span");
    meta.className = "quest-meta";
    meta.textContent = "Loại: " + quest.category + " · Điểm: " + quest.points;

    const button = document.createElement("button");
    button.type = "button";
    button.className = done ? "btn btn-ghost" : "btn btn-primary";
    button.textContent = done ? "Đã nhận điểm" : "Hoàn thành quest";
    button.disabled = done;
    button.setAttribute("data-quest-id", quest.id);

    item.appendChild(title);
    item.appendChild(meta);
    item.appendChild(button);
    box.appendChild(item);
  }
}

function questComplete(questId) {
  const quest = questState.quests.filter(function (q) { return q.id === questId; })[0];
  if (!quest || questState.scores[quest.id]) {
    return;
  }
  questState.scores[quest.id] = true;

  // Cập nhật bảng xếp hạng cho tài khoản hiện tại.
  const total = questTotalScore();
  const entry = {
    name: questState.account.name,
    email: questState.account.email,
    score: total,
    category: quest.category
  };

  // Nếu đã có entry cùng tên/email thì cập nhật điểm cao nhất.
  let found = -1;
  for (let index = 0; index < questState.leaderboard.length; index += 1) {
    const item = questState.leaderboard[index];
    if (item.email && item.email === questState.account.email) {
      found = index;
      break;
    }
    if (!item.email && item.name === questState.account.name) {
      found = index;
      break;
    }
  }

  if (found === -1) {
    questState.leaderboard.push(entry);
  } else {
    if (entry.score > questState.leaderboard[found].score) {
      questState.leaderboard[found] = entry;
    }
  }

  questSave();
  questRenderQuests();
  questRenderLeaderboard();
}

function questTotalScore() {
  let total = 0;
  for (let index = 0; index < questState.quests.length; index += 1) {
    const quest = questState.quests[index];
    if (questState.scores[quest.id]) {
      total += quest.points;
    }
  }
  return total;
}

function questRenderLeaderboard() {
  const box = document.getElementById("quest-leaderboard");
  const filter = document.getElementById("quest-filter");
  if (!box) {
    return;
  }

  const selectedFilter = filter ? filter.value : "all";

  let entries = questState.leaderboard.slice();
  if (selectedFilter !== "all") {
    entries = entries.filter(function (entry) {
      return entry.category === selectedFilter;
    });
  }

  entries.sort(function (a, b) {
    return b.score - a.score;
  });

  box.innerHTML = "";
  if (entries.length === 0) {
    box.innerHTML = '<p class="muted">Chưa có dữ liệu bảng xếp hạng.</p>';
    return;
  }

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const row = document.createElement("div");
    row.className = "leaderboard-row";
    row.innerHTML =
      "<span>" + (index + 1) + ". " + (entry.name || "Khách") + "</span>" +
      "<strong>" + entry.score + " điểm</strong>";
    box.appendChild(row);
  }
}

function setupQuest() {
  questLoad();
  questRenderAccount();
  questRenderQuests();
  questRenderLeaderboard();

  const guestButton = document.getElementById("quest-guest-button");
  const gmailButton = document.getElementById("quest-gmail-button");
  const guestNameInput = document.getElementById("quest-guest-name");
  const questList = document.getElementById("quest-list");
  const filter = document.getElementById("quest-filter");

  if (guestButton) {
    guestButton.addEventListener("click", function () {
      const name = guestNameInput && guestNameInput.value.trim()
        ? guestNameInput.value.trim()
        : "Khách";
      questState.account = { mode: "guest", name: name, email: null };
      questSave();
      questRenderAccount();
    });
  }

  if (gmailButton) {
    gmailButton.addEventListener("click", function () {
      // Kiến trúc sẵn sàng nối Google OAuth/Firebase; hiện tại dùng fallback nhập email.
      const email = window.prompt("Nhập email Gmail để liên kết (chế độ offline):");
      if (!email) {
        return;
      }
      const name = email.split("@")[0] || "Người dùng";
      questState.account = { mode: "gmail", name: name, email: email };
      questSave();
      questRenderAccount();
    });
  }

  if (questList) {
    questList.addEventListener("click", function (event) {
      const button = event.target.closest("button[data-quest-id]");
      if (button) {
        questComplete(button.getAttribute("data-quest-id"));
      }
    });
  }

  if (filter) {
    filter.addEventListener("change", questRenderLeaderboard);
  }
}

// setupQuest được gọi từ main.js sau khi DOM sẵn sàng.