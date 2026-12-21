// Name: DangoAI
// ID: dangoai
// Description: Add AI Chatbots to your CattyMod Projects!
// By: Noahscratch493
// License: MIT

(function (Scratch) {
    "use strict";

    if (!Scratch.extensions.unsandboxed) {
        throw new Error(
            "DangoAI must be run as an unsandboxed extension."
        );
    }

    class DangoAI {
        constructor() {
            this.webllm = null;
            this.engine = null;

            this.currentModel = "";
            this.modelReady = false;

            this.loading = false;
            this.generating = false;

            this.status = "Not loaded";
            this.error = "";
            this.progress = "";

            this.groups = {};

            this.localAIEnabled = false;
            this.onlineChatIDs = {};
            this.groupwidePrompt = "";

            this.models = [
                {
                    name: "Llama 3.2 1B",
                    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC"
                },
                {
                    name: "Qwen 3 0.6B",
                    id: "Qwen3-0.6B-q4f16_1-MLC"
                },
                {
                    name: "Qwen 3 1.7B",
                    id: "Qwen3-1.7B-q4f16_1-MLC"
                },
                {
                    name: "SmolLM2 360M",
                    id: "SmolLM2-360M-Instruct-q4f16_1-MLC"
                },
                {
                    name: "SmolLM2 1.7B",
                    id: "SmolLM2-1.7B-Instruct-q4f16_1-MLC"
                }
            ];
        }

        getInfo() {
            return {
                id: "dangoai",
                name: "DangoAI",

                docsURI:
                    "https://cattymod.app/docs/extensions/dangoai",

                color1: "#ff9f43",
                color2: "#f39c12",
                color3: "#d68910",

                isDynamic: true,

                blocks: this.getBlocks(),

                menus: {
                    models: {
                        acceptReporters: true,
                        items: this.models.map(model => ({
                            text: model.name,
                            value: model.id
                        }))
                    }
                }
            };
        }

        getBlocks() {
            const blocks = [
                {
                    opcode: "onlineAI",
                    blockType: Scratch.BlockType.REPORTER,
                    text: "Online AI chat in Group [GROUP] with message [MESSAGE]",
                    arguments: {
                        GROUP: {
                            type: Scratch.ArgumentType.NUMBER,
                            defaultValue: 1
                        },
                        MESSAGE: {
                            type: Scratch.ArgumentType.STRING,
                            defaultValue: "Hello!"
                        }
                    }
                },

                {
                    opcode: "clearOnlineAIGroup",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "Clear Online AI Group [GROUP]",
                    arguments: {
                        GROUP: {
                            type: Scratch.ArgumentType.NUMBER,
                            defaultValue: 1
                        }
                    }
                },

                // Palette button directly beneath the two Online AI blocks.
                {
                    blockType: "button",
                    text: this.localAIEnabled
                        ? "Disable Local AI"
                        : "Enable Local AI",
                    func: "toggleLocalAIBlocks"
                }
            ];

            const localBlocks = [
                {
                    opcode: "setLLM",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "Set LLM to [MODEL]",
                    arguments: {
                        MODEL: {
                            type: Scratch.ArgumentType.STRING,
                            menu: "models"
                        }
                    }
                },

                {
                    opcode: "chat",
                    blockType: Scratch.BlockType.REPORTER,
                    text: "Chat in Group [GROUP] with message [MESSAGE]",
                    arguments: {
                        GROUP: {
                            type: Scratch.ArgumentType.NUMBER,
                            defaultValue: 1
                        },
                        MESSAGE: {
                            type: Scratch.ArgumentType.STRING,
                            defaultValue: "Hello!"
                        }
                    }
                },

                {
                    opcode: "setGroupwidePrompt",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "Set groupwide prompt to [PROMPT]",
                    arguments: {
                        PROMPT: {
                            type: Scratch.ArgumentType.STRING,
                            defaultValue:
                                "This is a game where you battle using Rock Paper Scissors."
                        }
                    }
                },

                {
                    opcode: "setPersonality",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "Set Personality for Group [GROUP] to [PERSONALITY]",
                    arguments: {
                        GROUP: {
                            type: Scratch.ArgumentType.NUMBER,
                            defaultValue: 1
                        },
                        PERSONALITY: {
                            type: Scratch.ArgumentType.STRING,
                            defaultValue:
                                "You are a helpful and friendly AI assistant."
                        }
                    }
                },

                {
                    opcode: "clearGroup",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "Clear Group [GROUP]",
                    arguments: {
                        GROUP: {
                            type: Scratch.ArgumentType.NUMBER,
                            defaultValue: 1
                        }
                    }
                },

                {
                    opcode: "clearAllGroups",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "Clear all groups"
                },

                "---",

                {
                    opcode: "currentLLM",
                    blockType: Scratch.BlockType.REPORTER,
                    text: "current LLM"
                },

                {
                    opcode: "aiStatus",
                    blockType: Scratch.BlockType.REPORTER,
                    text: "AI status"
                },

                {
                    opcode: "loadingProgress",
                    blockType: Scratch.BlockType.REPORTER,
                    text: "loading progress"
                },

                {
                    opcode: "lastError",
                    blockType: Scratch.BlockType.REPORTER,
                    text: "AI error"
                }
            ];

            if (this.localAIEnabled) {
                blocks.push({
                    blockType: Scratch.BlockType.LABEL || "label",
                    text: "Local AI"
                });
            }

            // Keep block definitions registered for existing scripts.
            // Hide them from the palette until Local AI is enabled.
            blocks.push(
                ...localBlocks.map(block => {
                    if (typeof block === "string") {
                        return block;
                    }

                    return {
                        ...block,
                        hideFromPalette: !this.localAIEnabled
                    };
                })
            );

            return blocks;
        }

        toggleLocalAIBlocks() {
            if (!this.localAIEnabled) {
                const confirmed = window.confirm(
                    "Local AI is not recommended. Are you still sure?"
                );

                if (!confirmed) {
                    return;
                }

                this.localAIEnabled = true;
            } else {
                // Disabling Local AI does not require confirmation.
                this.localAIEnabled = false;
            }

            const runtime = Scratch.vm && Scratch.vm.runtime;

            if (
                runtime &&
                typeof runtime.requestToolboxExtensionsUpdate === "function"
            ) {
                runtime.requestToolboxExtensionsUpdate();
            } else if (
                Scratch.vm &&
                Scratch.vm.extensionManager &&
                typeof Scratch.vm.extensionManager.refreshBlocks === "function"
            ) {
                Scratch.vm.extensionManager.refreshBlocks("dangoai");
            } else if (
                Scratch.vm &&
                typeof Scratch.vm.refreshWorkspace === "function"
            ) {
                Scratch.vm.refreshWorkspace();
            } else {
                console.warn(
                    "[DangoAI] This editor does not expose a palette refresh method."
                );
            }
        }

        // =========================================================
        // Online AI
        // =========================================================

        async onlineAI(args) {
            const groupNumber = Math.floor(Number(args.GROUP));

            const groupID = String(
                Number.isFinite(groupNumber) && groupNumber >= 1
                    ? groupNumber
                    : 1
            );

            const prompt = String(args.MESSAGE || "");

            if (!prompt.trim()) {
                return "";
            }

            const previousID =
                this.onlineChatIDs[groupID] || null;

            const makeRequest = async id => {
                const params = new URLSearchParams();

                params.set("prompt", prompt);

                if (id) {
                    params.set("id", id);
                }

                const response = await fetch(
                    "https://ai.cattymod.app/?" +
                    params.toString()
                );

                const data = await response.json();

                return {
                    response,
                    data
                };
            };

            try {
                this.error = "";
                this.status = "Online AI generating...";

                let {
                    response,
                    data
                } = await makeRequest(previousID);

                // Start a new chat if the previous ID expired.
                if (
                    previousID &&
                    response.status === 404 &&
                    /not found|expired/i.test(data.error || "")
                ) {
                    delete this.onlineChatIDs[groupID];

                    ({
                        response,
                        data
                    } = await makeRequest(null));
                }

                if (!response.ok || !data.success) {
                    throw new Error(
                        data.error || "Online AI request failed."
                    );
                }

                if (data.id) {
                    this.onlineChatIDs[groupID] = data.id;
                }

                this.status = "Online AI ready";

                return String(data.response || "");
            } catch (error) {
                this.error =
                    error?.message || String(error);

                this.status = "Online AI error";

                console.error(
                    "[DangoAI] Online AI error:",
                    error
                );

                return "";
            }
        }

        clearOnlineAIGroup(args) {
            const number = Math.floor(Number(args.GROUP));

            const groupID = String(
                Number.isFinite(number) && number >= 1
                    ? number
                    : 1
            );

            delete this.onlineChatIDs[groupID];

            this.status = "Online AI group cleared";
        }

        // =========================================================
        // WebGPU
        // =========================================================

        async checkWebGPU() {
            if (!navigator.gpu) {
                this.status = "WebGPU unavailable";

                this.error =
                    "WebGPU is not available in this browser.";

                return false;
            }

            try {
                const adapter =
                    await navigator.gpu.requestAdapter();

                if (!adapter) {
                    this.status = "WebGPU unavailable";

                    this.error =
                        "No WebGPU adapter was found.";

                    return false;
                }

                return true;
            } catch (error) {
                this.status = "WebGPU error";

                this.error =
                    error?.message || String(error);

                return false;
            }
        }

        // =========================================================
        // Load WebLLM
        // =========================================================

        async loadWebLLM() {
            if (this.webllm) {
                return this.webllm;
            }

            this.status = "Loading WebLLM...";
            this.error = "";

            try {
                this.webllm = await import(
                    "https://esm.run/@mlc-ai/web-llm"
                );

                this.status = "WebLLM loaded";

                return this.webllm;
            } catch (error) {
                this.status = "WebLLM failed";

                this.error =
                    error?.message || String(error);

                throw error;
            }
        }

        // =========================================================
        // Groups
        // =========================================================

        getGroup(number) {
            let id = Math.floor(Number(number));

            if (!Number.isFinite(id)) {
                id = 1;
            }

            if (id < 1) {
                id = 1;
            }

            id = String(id);

            if (!this.groups[id]) {
                this.groups[id] = {
                    personality: "",
                    messages: []
                };
            }

            return this.groups[id];
        }

        // =========================================================
        // Groupwide Prompt
        // =========================================================

        setGroupwidePrompt(args) {
            this.groupwidePrompt =
                String(args.PROMPT || "");
        }

        // =========================================================
        // Group Personality
        // =========================================================

        setPersonality(args) {
            const group =
                this.getGroup(args.GROUP);

            group.personality =
                String(args.PERSONALITY || "");
        }

        // =========================================================
        // Clear Group
        // =========================================================

        clearGroup(args) {
            const group =
                this.getGroup(args.GROUP);

            group.messages = [];
        }

        // =========================================================
        // Clear All Groups
        // =========================================================

        clearAllGroups() {
            this.groups = {};
        }

        // =========================================================
        // Safely unload engine
        // =========================================================

        async unloadEngine() {
            this.modelReady = false;

            if (!this.engine) {
                return;
            }

            try {
                if (
                    typeof this.engine.unload === "function"
                ) {
                    await this.engine.unload();
                }
            } catch (error) {
                console.warn(
                    "[DangoAI] Engine unload warning:",
                    error
                );
            }

            this.engine = null;
        }

        // =========================================================
        // Load Model
        // =========================================================

        async setLLM(args) {
            const modelID =
                String(args.MODEL || "");

            const model =
                this.models.find(
                    m => m.id === modelID
                );

            if (!model) {
                this.error =
                    "Unknown model: " + modelID;

                return;
            }

            if (this.loading) {
                this.error =
                    "A model is already loading.";

                return;
            }

            // If the exact model is already loaded, do not recreate it.
            if (
                this.modelReady &&
                this.engine &&
                this.currentModel === modelID
            ) {
                this.status = "Ready";
                return;
            }

            this.loading = true;
            this.modelReady = false;
            this.error = "";
            this.progress = "";

            try {
                this.status = "Checking WebGPU...";

                const gpuOK =
                    await this.checkWebGPU();

                if (!gpuOK) {
                    return;
                }

                const webllm =
                    await this.loadWebLLM();

                // Completely remove the old engine.
                await this.unloadEngine();

                this.currentModel = modelID;

                this.status =
                    "Loading " + model.name + "...";

                this.progress = "Starting model...";

                this.engine =
                    await webllm.CreateMLCEngine(
                        modelID,
                        {
                            initProgressCallback: report => {
                                this.progress =
                                    report?.text || "";

                                this.status =
                                    this.progress;

                                console.log(
                                    "[DangoAI]",
                                    this.progress
                                );
                            },

                            logLevel: "ERROR"
                        }
                    );

                // Mark ready only after CreateMLCEngine resolves.
                this.modelReady = true;

                this.status = "Ready";
                this.progress = "Model ready";

                console.log(
                    "[DangoAI] Model ready:",
                    modelID
                );
            } catch (error) {
                console.error(
                    "[DangoAI] Model loading error:",
                    error
                );

                this.modelReady = false;
                this.engine = null;

                this.status = "Model loading failed";

                this.error =
                    error?.message || String(error);
            } finally {
                this.loading = false;
            }
        }

        // =========================================================
        // Make sure model is actually usable
        // =========================================================

        async ensureModelReady() {
            if (this.engine && this.modelReady) {
                return true;
            }

            this.error =
                "The selected model is not loaded. Use Set LLM to load it.";

            this.status = "Model not loaded";

            return false;
        }

        // =========================================================
        // Local AI Chat
        // =========================================================

        async chat(args) {
            const group =
                this.getGroup(args.GROUP);

            const text =
                String(args.MESSAGE || "");

            if (!text.trim()) {
                return "";
            }

            const ready =
                await this.ensureModelReady();

            if (!ready) {
                return "";
            }

            if (this.generating) {
                this.error =
                    "The AI is already generating a response.";

                return "";
            }

            this.generating = true;
            this.status = "Generating...";
            this.error = "";

            group.messages.push({
                role: "user",
                content: text
            });

            try {
                // The groupwide prompt always applies.
                // The group's personality is added after it.
                const systemPrompt = [
                    this.groupwidePrompt,
                    group.personality
                ]
                    .filter(
                        prompt =>
                            prompt && prompt.trim()
                    )
                    .join("\n\n");

                const messages = [
                    {
                        role: "system",
                        content:
                            systemPrompt ||
                            "You are a helpful and friendly AI assistant."
                    },

                    ...group.messages
                ];

                let result;

                try {
                    result =
                        await this.engine.chat.completions.create({
                            messages,
                            temperature: 0.7,
                            max_tokens: 512
                        });
                } catch (error) {
                    // Mark the engine unusable if WebLLM says
                    // that its model is no longer loaded.
                    if (
                        String(error?.message || "")
                            .toLowerCase()
                            .includes("model not loaded")
                    ) {
                        this.modelReady = false;

                        this.status =
                            "Model needs reloading";
                    }

                    throw error;
                }

                const answer = String(
                    result
                        ?.choices?.[0]
                        ?.message?.content || ""
                ).trim();

                group.messages.push({
                    role: "assistant",
                    content: answer
                });

                this.status = "Ready";

                return answer;
            } catch (error) {
                console.error(
                    "[DangoAI] Chat error:",
                    error
                );

                // Remove the failed user message.
                group.messages.pop();

                this.error =
                    error?.message || String(error);

                return "";
            } finally {
                this.generating = false;

                if (this.modelReady) {
                    this.status = "Ready";
                }
            }
        }

        // =========================================================
        // Reporters
        // =========================================================

        currentLLM() {
            const model =
                this.models.find(
                    m => m.id === this.currentModel
                );

            return model
                ? model.name
                : "None";
        }

        aiStatus() {
            return this.status;
        }

        loadingProgress() {
            return this.progress;
        }

        lastError() {
            return this.error;
        }
    }

    Scratch.extensions.register(
        new DangoAI()
    );

})(Scratch);
