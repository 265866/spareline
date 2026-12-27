import { createContext, useContext } from "react";
import { onSessionEnd } from "./account";
import type { Resource, StatusView } from "./api";
import { createStore } from "./store";

// The one read of /status, which the frame, the alerts and every phone card
// share.
export const StatusContext = createContext<Resource<StatusView>>({
	data: undefined,
	error: null,
	errorStatus: null,
	reload: () => {},
});

export const useStatus = () => useContext(StatusContext);

// The same answer outside React, for a question that is open.
export const latestStatus = createStore<StatusView | undefined>(undefined);
onSessionEnd(() => latestStatus.set(undefined));
