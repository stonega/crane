// Subtle path illumination & click-to-expand/collapse for the home page Linux `tree` directory listing

export function initAppTree() {
	const treeEl = document.querySelector("[data-app-tree]");
	if (!treeEl) return;

	const rootToggle = treeEl.querySelector("[data-tree-toggle-all]");
	const branchEls = [...treeEl.querySelectorAll(".app-branch")];
	const leafRows = [...treeEl.querySelectorAll(".app-tree__row--leaf")];

	let hoveredRow = null;
	let hoveredBranch = null;
	let focusedRow = null;
	let focusedBranch = null;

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
			panelEl.inert = collapsed;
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

		if (headerEl) {
			headerEl.addEventListener("mouseenter", () => {
				hoveredBranch = branchEl;
				syncActive();
			});
			headerEl.addEventListener("mouseleave", () => {
				if (hoveredBranch === branchEl) {
					hoveredBranch = null;
					syncActive();
				}
			});
		}

		if (toggleBtn) {
			toggleBtn.addEventListener("click", () => {
				const isCollapsed = branchEl.classList.contains("is-collapsed");
				setBranchExpanded(branchEl, isCollapsed);
				syncRootToggle();
			});
			toggleBtn.addEventListener("focusin", () => {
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

	if (rootToggle) {
		rootToggle.addEventListener("click", () => {
			const anyExpanded = branchEls.some((branch) => !branch.classList.contains("is-collapsed"));
			const nextExpanded = !anyExpanded;
			for (const branchEl of branchEls) {
				setBranchExpanded(branchEl, nextExpanded);
			}
			syncRootToggle();
		});
	}

	for (const row of leafRows) {
		const leafEl = row.querySelector(".app-leaf");
		if (!leafEl) continue;

		leafEl.addEventListener("mouseenter", () => {
			hoveredRow = row;
			syncActive();
		});
		leafEl.addEventListener("mouseleave", () => {
			if (hoveredRow === row) {
				hoveredRow = null;
				syncActive();
			}
		});
		leafEl.addEventListener("focusin", () => {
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

	treeEl.addEventListener("mouseleave", () => {
		if (hoveredRow || hoveredBranch) {
			hoveredRow = null;
			hoveredBranch = null;
			syncActive();
		}
	});

	syncRootToggle();
}
