const track = document.querySelector(".gallery__track");

const items = track ? Array.from(track.querySelectorAll(".gallery__item")) : [];

const prevButton = document.querySelector(".gallery__control--prev");

const nextButton = document.querySelector(".gallery__control--next");

const dots = document.querySelectorAll(".gallery-dot");

let currentIndex = 0;

if (track && items.length > 0 && prevButton && nextButton) {
  const gallery = track.closest(".gallery");
  const carousel = track.closest(".gallery-section");
  const firstClone = items[0].cloneNode(true);
  const lastClone = items[items.length - 1].cloneNode(true);
  const clones = [firstClone, lastClone];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let displayedItem = items[0];
  let resetAfterTransition = false;
  let autoplayEnabled = !reduceMotion.matches;
  let focusPaused = false;
  let autoplayTimer;

  clones.forEach((clone) => {
    clone.removeAttribute("href");
    clone.setAttribute("aria-hidden", "true");
    clone.querySelector("img")?.setAttribute("alt", "");
  });

  track.insertBefore(lastClone, items[0]);
  track.append(firstClone);

  function centerItem(item, animate = true) {
    if (!animate) {
      track.style.transition = "none";
    }

    const galleryStyle = window.getComputedStyle(gallery);
    const contentWidth =
      gallery.clientWidth -
      parseFloat(galleryStyle.paddingLeft) -
      parseFloat(galleryStyle.paddingRight);
    const offset = item.offsetLeft - (contentWidth - item.offsetWidth) / 2;
    track.style.transform = `translateX(-${offset}px)`;

    if (!animate) {
      track.getBoundingClientRect();
      track.style.transition = "";
    }
  }

  function updateGallery(item = items[currentIndex], animate = true) {
    displayedItem = item;

    [...items, ...clones].forEach((slide) => {
      slide.classList.toggle("is-active", slide === displayedItem);
    });

    dots.forEach((dot, index) => {
      const isActive = index === currentIndex;
      dot.classList.toggle("is-active", isActive);
      dot.setAttribute("aria-current", String(isActive));
    });

    centerItem(displayedItem, animate);
  }

  function showNext() {
    resetAfterTransition = currentIndex === items.length - 1;
    currentIndex = (currentIndex + 1) % items.length;
    updateGallery(resetAfterTransition ? firstClone : items[currentIndex]);
  }

  function showPrevious() {
    resetAfterTransition = currentIndex === 0;
    currentIndex = (currentIndex - 1 + items.length) % items.length;
    updateGallery(resetAfterTransition ? lastClone : items[currentIndex]);
  }

  function showIndex(index) {
    resetAfterTransition = false;
    currentIndex = index;
    updateGallery();
  }

  function startAutoplay() {
    window.clearInterval(autoplayTimer);
    autoplayTimer = window.setInterval(() => {
      if (
        !autoplayEnabled ||
        document.hidden ||
        carousel.matches(":hover") ||
        focusPaused
      ) {
        return;
      }

      showNext();
    }, 5000);
  }

  track.addEventListener("transitionend", (event) => {
    if (event.propertyName !== "transform" || !resetAfterTransition) return;

    resetAfterTransition = false;
    updateGallery(items[currentIndex], false);
  });

  nextButton.addEventListener("click", showNext);
  prevButton.addEventListener("click", showPrevious);

  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      if (index < items.length) showIndex(index);
    });
  });

  carousel.addEventListener("focusin", () => {
    focusPaused = true;
  });

  carousel.addEventListener("focusout", (event) => {
    if (!carousel.contains(event.relatedTarget)) {
      focusPaused = false;
    }
  });

  window.addEventListener("resize", () => {
    centerItem(displayedItem, false);
  });

  updateGallery(items[0], false);
  startAutoplay();
}
