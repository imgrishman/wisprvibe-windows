const menuToggle = document.getElementById("menuToggle");
const mobileMenu = document.getElementById("mobileMenu");
const scrollButtons = document.querySelectorAll("[data-scroll]");

if (menuToggle && mobileMenu) {
  menuToggle.addEventListener("click", () => {
    const isOpen = mobileMenu.classList.toggle("open");
    menuToggle.textContent = isOpen ? "Close" : "Menu";
  });
}

scrollButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetId = btn.getAttribute("data-scroll");
    if (!targetId) return;
    const section = document.getElementById(targetId);
    if (section) {
      section.scrollIntoView({ behavior: "smooth" });
    }
    mobileMenu?.classList.remove("open");
  });
});

const navButtons = document.querySelectorAll(".desktop-links button");
const sectionIds = ["home", "lab", "spec", "bin"];

function setActiveNav() {
  let active = "home";
  for (const id of sectionIds) {
    const el = document.getElementById(id);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.top <= 140 && rect.bottom >= 140) {
      active = id;
      break;
    }
  }
  navButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-scroll") === active);
  });
}

window.addEventListener("scroll", setActiveNav, { passive: true });
setActiveNav();
