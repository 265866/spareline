import { createContext, useContext } from "react";
import type { Resource, StatusView } from "./api";

// The one read of /status, which the frame, the alerts and every phone card
// share.
export const StatusContext = createContext<Resource<StatusView>>({
	data: undefined,
	error: null,
	errorStatus: null,
	reload: () => {},
});

export const useStatus = () => useContext(StatusContext);
