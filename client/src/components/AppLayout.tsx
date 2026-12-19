import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { useSocket } from "../socket/SocketProvider.js";

export function AppLayout() {
  const navigate = useNavigate();
  const { roomNotice, clearRoomNotice } = useSocket();

  useEffect(() => {
    if (
      roomNotice === "You were removed from the room by the host" ||
      roomNotice === "You left the room."
    ) {
      navigate("/", { replace: true });
    }
  }, [roomNotice, navigate]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {roomNotice && (
        <div
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-4 border-b border-amber-700/60 bg-amber-950 px-5 py-3 text-sm text-amber-100"
          role="alert"
        >
          {roomNotice}
          <button
            className="font-semibold underline"
            onClick={clearRoomNotice}
            type="button"
          >
            Dismiss
          </button>
        </div>
      )}
      <Outlet />
    </div>
  );
}
