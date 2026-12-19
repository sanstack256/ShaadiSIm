BACKEND_DIR := $(abspath $(ARTIFACTS_DIR)/../../..)
ESBUILD := $(BACKEND_DIR)/node_modules/.bin/esbuild
ESBUILD_FLAGS := --bundle --platform=node --target=node22 --format=cjs --minify --sourcemap

build-ApiHealthFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/api-health.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-ApiSessionFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/api-session.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-ApiAuthorizerFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/api-authorizer.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-ApiWeddingFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/api-wedding.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-ApiWorkflowsFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/api-workflows.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-ApiPlansFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/api-plans.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-WfValidateInputFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/wf-validate-input.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-WfSolveSeatingFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/wf-solve-seating.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-WfRepairRsvpFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/wf-repair-rsvp.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-WfEvaluatePlanFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/wf-evaluate-plan.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js

build-WfPersistResultFunction:
	cd $(BACKEND_DIR) && $(ESBUILD) src/handlers/wf-persist-result.ts $(ESBUILD_FLAGS) --outfile=$(ARTIFACTS_DIR)/index.js
