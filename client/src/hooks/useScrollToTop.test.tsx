// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useScrollToTop } from "./useScrollToTop.js";

function RouteProbe() {
  useScrollToTop();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <>
      <p>{location.pathname}</p>
      <button onClick={() => navigate("/next")} type="button">
        Navigate
      </button>
      <button onClick={() => navigate("?mode=quiz")} type="button">
        Change search
      </button>
    </>
  );
}

describe("useScrollToTop", () => {
  const scrollTo = vi.fn();

  beforeEach(() => {
    scrollTo.mockClear();
    Object.defineProperty(window, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });
  });

  afterEach(() => cleanup());

  it("scrolls instantly to the top when the pathname changes", () => {
    render(
      <MemoryRouter initialEntries={["/current"]}>
        <RouteProbe />
      </MemoryRouter>,
    );

    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: 0,
      left: 0,
      behavior: "instant",
    });

    fireEvent.click(screen.getByRole("button", { name: "Navigate" }));

    expect(screen.getByText("/next")).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it("does not scroll again when only the search string changes", () => {
    render(
      <MemoryRouter initialEntries={["/current"]}>
        <RouteProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Change search" }));

    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});
