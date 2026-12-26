// Subtle path illumination & click-to-expand/collapse for the home page Linux `tree` directory listing

export function initAppTree() {
	const treeEl = document.querySelector("[data-app-tree]");
	if (!treeEl) return;

	const rootEl = treeEl.querySelector(".app-tree__root");
	const rootToggle = treeEl.querySelector("[data-tree-toggle-all]");
	const branchEls = [...treeEl.querySelectorAll(".app-branch")];
	const leafRows = [...treeEl.querySelectorAll(".app-tree__row--leaf")];

	let hoveredRow = null;
	let hoveredBranch = null;
	let focusedRow = null;
	let focusedBranch = null;

	const isMousePointer = (event) => !event.pointerType || event.pointerType === "mouse";
	const isKeyboardFocus = (el) => {
		try {
			return el.matches(":focus-visible");
		} catch {
			return true;
		}
	};

	const syncActive = () => {
		const activeRow = hoveredRow || focusedRow;
		const activeBranch = activeRow ? activeRow.closest(".app-branch") : hoveredBranch || focusedBranch;

		for (const row of leafRows) {
			row.classList.toggle("is-active", row === activeRow);
		}
		for (const branch of branchEls) {
			branch.classList.toggle("is-active", branch === activeBranch);
		}
	};

	const syncRootToggle = () => {
		if (!rootToggle) return;
		const anyExpanded = branchEls.some((branch) => !branch.classList.contains("is-collapsed"));
		rootToggle.setAttribute("aria-expanded", String(anyExpanded));
		rootToggle.setAttribute("aria-label", anyExpanded ? "Collapse all app directories" : "Expand all app directories");
	};

	const setBranchExpanded = (branchEl, expanded) => {
		const toggleBtn = branchEl.querySelector("[data-branch-toggle]");
		const panelEl = branchEl.querySelector("[data-branch-panel]");
		const collapsed = !expanded;

		branchEl.classList.toggle("is-collapsed", collapsed);
		if (toggleBtn) {
			toggleBtn.setAttribute("aria-expanded", String(expanded));
		}
		if (panelEl) {
			if ("inert" in panelEl) {
				panelEl.inert = collapsed;
			}
			if (collapsed) {
				panelEl.setAttribute("aria-hidden", "true");
			} else {
				panelEl.removeAttribute("aria-hidden");
			}
		}

		if (collapsed) {
			if (hoveredRow && branchEl.contains(hoveredRow)) hoveredRow = null;
			if (focusedRow && branchEl.contains(focusedRow)) focusedRow = null;
			syncActive();
		}
	};

	for (const branchEl of branchEls) {
		const headerEl = branchEl.querySelector("[data-branch-header]");
		const toggleBtn = branchEl.querySelector("[data-branch-toggle]");
		const toggleBranch = () => {
			const isCollapsed = branchEl.classList.contains("is-collapsed");
			setBranchExpanded(branchEl, isCollapsed);
			syncRootToggle();
		};

		if (headerEl) {
			headerEl.addEventListener("pointerenter", (event) => {
				if (!isMousePointer(event)) return;
				hoveredBranch = branchEl;
				syncActive();
			});
			headerEl.addEventListener("pointerleave", (event) => {
				if (!isMousePointer(event)) return;
				if (hoveredBranch === branchEl) {
					hoveredBranch = null;
					syncActive();
				}
			});
			headerEl.addEventListener("click", (event) => {
				if (toggleBtn && toggleBtn.contains(event.target)) return;
				toggleBranch();
			});
		}

		if (toggleBtn) {
			toggleBtn.addEventListener("click", toggleBranch);
			toggleBtn.addEventListener("focusin", () => {
				if (!isKeyboardFocus(toggleBtn)) return;
				focusedBranch = branchEl;
				syncActive();
			});
			toggleBtn.addEventListener("focusout", () => {
				if (focusedBranch === branchEl) {
					focusedBranch = null;
					syncActive();
				}
			});
		}
	}

	const toggleAll = () => {
		const anyExpanded = branchEls.some((branch) => !branch.classList.contains("is-collapsed"));
		const nextExpanded = !anyExpanded;
		for (const branchEl of branchEls) {
			setBranchExpanded(branchEl, nextExpanded);
		}
		syncRootToggle();
	};

	if (rootToggle) {
		rootToggle.addEventListener("click", toggleAll);
	}
	if (rootEl) {
		rootEl.addEventListener("click", (event) => {
			if (rootToggle && rootToggle.contains(event.target)) return;
			toggleAll();
		});
	}

	for (const row of leafRows) {
		const leafEl = row.querySelector(".app-leaf");
		if (!leafEl) continue;

		leafEl.addEventListener("pointerenter", (event) => {
			if (!isMousePointer(event)) return;
			hoveredRow = row;
			syncActive();
		});
		leafEl.addEventListener("pointerleave", (event) => {
			if (!isMousePointer(event)) return;
			if (hoveredRow === row) {
				hoveredRow = null;
				syncActive();
			}
		});
		leafEl.addEventListener("focusin", () => {
			if (!isKeyboardFocus(leafEl)) return;
			focusedRow = row;
			syncActive();
		});
		leafEl.addEventListener("focusout", () => {
			if (focusedRow === row) {
				focusedRow = null;
				syncActive();
			}
		});
	}

	treeEl.addEventListener("pointerleave", (event) => {
		if (!isMousePointer(event)) return;
		if (hoveredRow || hoveredBranch) {
			hoveredRow = null;
			hoveredBranch = null;
			syncActive();
		}
	});

	syncRootToggle();
}
