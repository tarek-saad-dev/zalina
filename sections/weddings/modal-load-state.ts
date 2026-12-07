export type ModalLoadState = {
  status: "idle" | "loading" | "ready" | "error";
  request: number;
};

type Action =
  | { type: "open" }
  | { type: "cancel" }
  | { type: "success" | "failure"; request: number };

export function modalLoadReducer(state: ModalLoadState, action: Action): ModalLoadState {
  switch (action.type) {
    case "open":
      return state.status === "ready" || state.status === "loading"
        ? state
        : { status: "loading", request: state.request + 1 };
    case "cancel":
      return state.status === "ready" ? state : { ...state, status: "idle" };
    case "success":
    case "failure":
      return state.status !== "loading" || state.request !== action.request
        ? state
        : { ...state, status: action.type === "success" ? "ready" : "error" };
  }
}
