import "@testing-library/jest-dom/vitest";

// jsdom no implementa la apertura ni el cierre de <dialog>.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};
