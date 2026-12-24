const events = new EventSource("/__crane_events");
events.onmessage = (event) => {
	if (event.data === "reload") {
		window.location.reload();
	}
};
