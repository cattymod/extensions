// Name: Ads
// ID: cattymodads
// Description: Add Mobile Game ads to your Projects!
// By: Noahscratch493
// License: MIT

(function (Scratch) {
    "use strict";

    if (!Scratch.extensions.unsandboxed) {
        throw new Error("Ads requires unsandboxed mode.");
    }

    const AD_LIST_URL = "https://me.cattymod.app/adtube.txt";
    const INFO_URL =
        "https://www.youtube.com/playlist?list=PLa9mdOx4sgKuWgT2a0jJIFHWkfRjViS_m";

    const DEFAULT_AD_TITLE = "Cats Explain Downloading Files";

    class AdsExtension {
        constructor() {
            this.ads = [];
            this.adsLoaded = false;

            this.manualNextAdTitle = "";

            this.currentAd = null;
            this.currentAdType = "Wait & Skip";

            this.adOpen = false;
            this._lastRewardEarned = false;

            this._skipDuration = 5;
            this.skipTimer = null;
            this.skipTimerFinished = false;

            this.overlay = null;
            this.confirmation = null;
            this.player = null;

            this.youtubeAPIReady = false;
            this.youtubeAPIRequested = false;

            this.noAdsCheckInterval = null;

            this.loadAds();
        }

        // -----------------------------
        // Extension information
        // -----------------------------

        getInfo() {
            return {
                id: "cattymodads",
                name: "Ads",
                docsURI: "https://cattymod.app/docs/extensions/ads",
                isDynamic: true,
                blocks: this.getBlocks(),

                menus: {
                    adTypes: {
                        acceptReporters: false,
                        items: [
                            { text: "Wait & Skip", value: "Wait & Skip" },
                            { text: "Reward Ad", value: "Reward Ad" }
                        ]
                    },

                    adTitles: {
                        acceptReporters: false,
                        items: this.ads.map(ad => ({
                            text: ad.title,
                            value: ad.title
                        })),
                        defaultValue: DEFAULT_AD_TITLE
                    }
                }
            };
        }

        getBlocks() {
            const blocks = [
                {
                    opcode: "showAd",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "show ad type [TYPE]",
                    arguments: {
                        TYPE: {
                            type: Scratch.ArgumentType.STRING,
                            menu: "adTypes"
                        }
                    }
                },

                {
                    opcode: "closeAd",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "close ad"
                },

                "---",

                {
                    opcode: "setSkipDuration",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "set skip duration to [SECONDS] seconds",
                    arguments: {
                        SECONDS: {
                            type: Scratch.ArgumentType.NUMBER,
                            defaultValue: 5
                        }
                    }
                },

                {
                    opcode: "skipDuration",
                    blockType: Scratch.BlockType.REPORTER,
                    text: "skip duration"
                },

                "---",

                {
                    opcode: "isAdOpen",
                    blockType: Scratch.BlockType.BOOLEAN,
                    text: "is ad open?"
                },

                {
                    opcode: "lastRewardEarned",
                    blockType: Scratch.BlockType.BOOLEAN,
                    text: "last reward earned?"
                }
            ];

            if (this.adsLoaded) {
                blocks.push("---");

                blocks.push({
                    opcode: "manuallySelectNextAd",
                    blockType: Scratch.BlockType.COMMAND,
                    text: "manually select next ad [TITLE]",
                    arguments: {
                        TITLE: {
                            type: Scratch.ArgumentType.STRING,
                            menu: "adTitles"
                        }
                    }
                });
            }

            return blocks;
        }

        refreshBlocks() {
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
                Scratch.vm.extensionManager.refreshBlocks("ads");
            } else if (
                Scratch.vm &&
                typeof Scratch.vm.refreshWorkspace === "function"
            ) {
                Scratch.vm.refreshWorkspace();
            }
        }

        // -----------------------------
        // No ads setting
        // -----------------------------

        areAdsDisabled() {
            try {
                return localStorage.getItem("cattymod:noAds") === "true";
            } catch (error) {
                return false;
            }
        }

        startNoAdsWatcher() {
            if (this.noAdsCheckInterval !== null) {
                return;
            }

            this.noAdsCheckInterval = setInterval(() => {
                if (this.areAdsDisabled() && this.adOpen) {
                    this.closeAd();
                }
            }, 250);
        }

        // -----------------------------
        // Load advertisements
        // -----------------------------

        async loadAds() {
            try {
                let response;

                try {
                    response = await fetch(AD_LIST_URL);

                    if (!response.ok) {
                        throw new Error("HTTP " + response.status);
                    }
                } catch (error) {
                    response = await fetch(
                        "https://corsproxy.io/?" +
                        encodeURIComponent(AD_LIST_URL)
                    );

                    if (!response.ok) {
                        throw new Error("HTTP " + response.status);
                    }
                }

                const text = await response.text();

                this.ads = this.parseAds(text);

                if (this.ads.length === 0) {
                    throw new Error("No valid YouTube ads were found.");
                }

                this.adsLoaded = true;
                this.refreshBlocks();

                console.log(
                    "Ads: Loaded " + this.ads.length + " advertisements."
                );
            } catch (error) {
                console.error(
                    "Ads: Failed to load advertisements:",
                    error
                );

                this.adsLoaded = false;
            }
        }

        parseAds(text) {
            const lines = text
                .split(/\r?\n/)
                .map(line => line.trim())
                .filter(line => line.length > 0);

            const ads = [];

            for (let i = 0; i < lines.length - 1; i++) {
                const title = lines[i];
                const url = lines[i + 1];
                const videoId = this.getVideoId(url);

                if (videoId) {
                    ads.push({
                        title,
                        url,
                        videoId
                    });

                    i++;
                }
            }

            return ads;
        }

        getVideoId(url) {
            try {
                const parsed = new URL(url);

                if (
                    ![
                        "youtube.com",
                        "www.youtube.com",
                        "m.youtube.com"
                    ].includes(parsed.hostname)
                ) {
                    return null;
                }

                if (parsed.pathname !== "/watch") {
                    return null;
                }

                const id = parsed.searchParams.get("v");

                return id && /^[a-zA-Z0-9_-]{11}$/.test(id)
                    ? id
                    : null;
            } catch (error) {
                return null;
            }
        }

        // -----------------------------
        // Blocks
        // -----------------------------

        async showAd(args) {
            if (this.areAdsDisabled()) {
                return;
            }

            if (this.adOpen) {
                this.closeAd();
            }

            if (!this.adsLoaded) {
                await this.loadAds();
            }

            // Check again after loading.
            if (this.areAdsDisabled()) {
                return;
            }

            if (this.ads.length === 0) {
                console.warn("Ads: No advertisements are available.");
                return;
            }

            this.currentAdType = args.TYPE || "Wait & Skip";

            if (this.currentAdType === "Reward Ad") {
                this._lastRewardEarned = false;
            }

            let selectedAd = null;

            if (this.manualNextAdTitle) {
                selectedAd = this.ads.find(
                    ad => ad.title === this.manualNextAdTitle
                );

                this.manualNextAdTitle = "";
            }

            if (!selectedAd) {
                selectedAd =
                    this.ads[Math.floor(Math.random() * this.ads.length)];
            }

            this.currentAd = selectedAd;
            this.adOpen = true;

            this.createOverlay();
            this.startSkipTimer();
            this.loadYouTubeAPI();
            this.startNoAdsWatcher();
        }

        closeAd() {
            this.adOpen = false;

            clearTimeout(this.skipTimer);

            this.skipTimer = null;
            this.skipTimerFinished = false;

            if (this.player) {
                try {
                    this.player.destroy();
                } catch (error) {
                    // Ignore player cleanup errors.
                }

                this.player = null;
            }

            if (this.overlay) {
                this.overlay.remove();
                this.overlay = null;
            }

            if (this.confirmation) {
                this.confirmation.remove();
                this.confirmation = null;
            }

            this.currentAd = null;
        }

        setSkipDuration(args) {
            const seconds = Number(args.SECONDS);

            if (!Number.isFinite(seconds)) {
                return;
            }

            this._skipDuration = Math.max(0, seconds);

            if (this.adOpen) {
                this.startSkipTimer();
            }
        }

        skipDuration() {
            return this._skipDuration;
        }

        isAdOpen() {
            return this.adOpen && !this.areAdsDisabled();
        }

        lastRewardEarned() {
            return this._lastRewardEarned;
        }

        manuallySelectNextAd(args) {
            if (!this.adsLoaded) {
                return;
            }

            this.manualNextAdTitle = args.TITLE || "";
        }

        // -----------------------------
        // Lucide icons
        // -----------------------------

        lucideIcon(name, size = 18) {
            const icons = {
                info: `
                    <circle cx="12" cy="12" r="10"/>
                    <path d="M12 16v-4"/>
                    <path d="M12 8h.01"/>
                `,

                external: `
                    <path d="M15 3h6v6"/>
                    <path d="M10 14 21 3"/>
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                `,

                skip: `
                    <path d="m5 4 10 8-10 8V4Z"/>
                    <path d="M19 5v14"/>
                `,

                shield: `
                    <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/>
                    <path d="m9 12 2 2 4-4"/>
                `
            };

            return `
                <svg
                    width="${size}"
                    height="${size}"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                >
                    ${icons[name] || ""}
                </svg>
            `;
        }

        // -----------------------------
        // Skip timer
        // -----------------------------

        startSkipTimer() {
            clearTimeout(this.skipTimer);

            this.skipTimerFinished = false;
            this.updateSkipButtons();

            this.skipTimer = setTimeout(() => {
                this.skipTimer = null;
                this.skipTimerFinished = true;

                this.updateSkipButtons();
            }, this._skipDuration * 1000);
        }

        updateSkipButtons() {
            if (!this.overlay) {
                return;
            }

            const earlyButton = this.overlay.querySelector(
                ".ads-early-skip"
            );

            const normalButton = this.overlay.querySelector(
                ".ads-normal-skip"
            );

            if (!this.skipTimerFinished) {
                if (normalButton) {
                    normalButton.style.display = "none";
                }

                if (earlyButton) {
                    earlyButton.style.display =
                        this.currentAdType === "Reward Ad"
                            ? "inline-flex"
                            : "none";
                }

                return;
            }

            if (earlyButton) {
                earlyButton.style.display = "none";
            }

            if (normalButton) {
                normalButton.style.display = "inline-flex";
            }
        }

        // -----------------------------
        // Ad overlay
        // -----------------------------

        createOverlay() {
            const overlay = document.createElement("div");

            overlay.className = "ads-overlay";

            overlay.style.cssText = `
                position: fixed;
                inset: 0;
                z-index: 999999;
                background: rgba(248, 247, 252, 0.98);
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 20px;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #202124;
            `;

            overlay.innerHTML = `
                <style>
                    .ads-card {
                        width: 100%;
                        max-width: 680px;
                        background: #fff;
                        border: 1px solid #e4dff0;
                        border-radius: 16px;
                        overflow: hidden;
                        box-shadow: 0 4px 20px rgba(65, 40, 110, .10);
                    }

                    .ads-header {
                        padding: 17px 20px;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        gap: 12px;
                        border-bottom: 1px solid #f0edf5;
                    }

                    .ads-sponsored {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        font-size: 13px;
                        color: #68616f;
                    }

                    .ads-sponsored-badge {
                        border: 1px solid #d9c9f5;
                        border-radius: 5px;
                        padding: 3px 8px;
                        font-size: 11px;
                        font-weight: 700;
                        color: #7135bd;
                        background: #f8f3ff;
                    }

                    .ads-info {
                        display: flex;
                        align-items: center;
                        gap: 7px;
                        border: 1px solid #e1d8ee;
                        border-radius: 22px;
                        background: white;
                        color: #62349c;
                        padding: 8px 13px;
                        font-size: 13px;
                        cursor: pointer;
                        transition: background .15s;
                    }

                    .ads-info:hover {
                        background: #f7f1ff;
                    }

                    .ads-content {
                        padding: 20px;
                    }

                    .ads-title {
                        font-size: 21px;
                        line-height: 1.35;
                        font-weight: 600;
                        margin-bottom: 14px;
                        color: #292331;
                    }

                    .ads-video-container {
                        width: 100%;
                        aspect-ratio: 16 / 9;
                        background: #000;
                        overflow: hidden;
                        border-radius: 10px;
                    }

                    .ads-video {
                        width: 100%;
                        height: 100%;
                        border: 0;
                    }

                    .ads-footer {
                        padding: 15px 20px;
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 12px;
                        border-top: 1px solid #f0edf5;
                        flex-wrap: wrap;
                    }

                    .ads-footer-note {
                        display: flex;
                        align-items: center;
                        gap: 7px;
                        color: #77707f;
                        font-size: 12px;
                    }

                    .ads-buttons {
                        display: flex;
                        align-items: center;
                        gap: 9px;
                    }

                    .ads-early-skip,
                    .ads-normal-skip {
                        display: none;
                        align-items: center;
                        justify-content: center;
                        gap: 8px;
                        border-radius: 22px;
                        padding: 10px 17px;
                        font-size: 13px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: background .15s, transform .15s;
                    }

                    .ads-early-skip {
                        color: #7135bd;
                        background: white;
                        border: 1px solid #d9c9f5;
                    }

                    .ads-early-skip:hover {
                        background: #f8f3ff;
                    }

                    .ads-normal-skip {
                        color: white;
                        background: #793dcc;
                        border: 1px solid #793dcc;
                    }

                    .ads-normal-skip:hover {
                        background: #632eaa;
                        border-color: #632eaa;
                    }

                    .ads-early-skip:active,
                    .ads-normal-skip:active,
                    .ads-info:active {
                        transform: scale(.97);
                    }

                    @media (max-width: 480px) {
                        .ads-content {
                            padding: 14px;
                        }

                        .ads-title {
                            font-size: 18px;
                        }

                        .ads-footer {
                            align-items: flex-start;
                            flex-direction: column;
                        }

                        .ads-buttons {
                            width: 100%;
                            justify-content: flex-end;
                        }
                    }
                </style>

                <div class="ads-card">
                    <div class="ads-header">
                        <div class="ads-sponsored">
                            <span class="ads-sponsored-badge">Ad</span>
                            <span>Sponsored</span>
                        </div>

                        <button class="ads-info">
                            <span class="ads-info-icon"></span>
                            About this ad
                        </button>
                    </div>

                    <div class="ads-content">
                        <div class="ads-title"></div>

                        <div class="ads-video-container">
                            <iframe
                                class="ads-video"
                                allow="encrypted-media; picture-in-picture"
                                allowfullscreen
                            ></iframe>
                        </div>
                    </div>

                    <div class="ads-footer">
                        <div class="ads-footer-note">
                            <span class="ads-shield-icon"></span>
                            Advertisement
                        </div>

                        <div class="ads-buttons">
                            <button class="ads-early-skip">
                                Skip without Reward
                            </button>

                            <button class="ads-normal-skip">
                                <span class="ads-skip-icon"></span>
                                Skip Ad
                            </button>
                        </div>
                    </div>
                </div>
            `;

            document.body.appendChild(overlay);
            this.overlay = overlay;

            overlay.querySelector(".ads-title").textContent =
                this.currentAd.title;

            overlay.querySelector(".ads-info-icon").innerHTML =
                this.lucideIcon("info", 16);

            overlay.querySelector(".ads-shield-icon").innerHTML =
                this.lucideIcon("shield", 15);

            overlay.querySelector(".ads-skip-icon").innerHTML =
                this.lucideIcon("skip", 16);

            const iframe = overlay.querySelector(".ads-video");

            iframe.src =
                "https://www.youtube-nocookie.com/embed/" +
                this.currentAd.videoId +
                "?autoplay=0&controls=1&rel=0&playsinline=1&enablejsapi=1&origin=" +
                encodeURIComponent(location.origin);

            overlay.querySelector(".ads-info").addEventListener(
                "click",
                () => {
                    window.open(INFO_URL, "_blank");
                }
            );

            overlay.querySelector(".ads-normal-skip").addEventListener(
                "click",
                () => {
                    if (
                        this.currentAdType === "Reward Ad" &&
                        this.skipTimerFinished
                    ) {
                        this._lastRewardEarned = true;
                    }

                    this.closeAd();
                }
            );

            overlay.querySelector(".ads-early-skip").addEventListener(
                "click",
                () => this.showSkipConfirmation()
            );

            this.updateSkipButtons();
        }

        // -----------------------------
        // Early skip confirmation
        // -----------------------------

        showSkipConfirmation() {
            if (!this.adOpen || this.confirmation) {
                return;
            }

            const modal = document.createElement("div");

            modal.style.cssText = `
                position: fixed;
                inset: 0;
                z-index: 1000001;
                background: rgba(25, 15, 40, .65);
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 20px;
                font-family: Arial, sans-serif;
            `;

            modal.innerHTML = `
                <div style="
                    width: 100%;
                    max-width: 380px;
                    background: #fff;
                    color: #292331;
                    border-radius: 16px;
                    padding: 23px;
                    box-sizing: border-box;
                    box-shadow: 0 10px 35px rgba(0,0,0,.25);
                ">
                    <div style="
                        font-size: 17px;
                        line-height: 1.5;
                        margin-bottom: 22px;
                    ">
                        Skipping will cause you to not recieve your reward.
                        Are you sure you want to skip?
                    </div>

                    <div style="
                        display: flex;
                        justify-content: flex-end;
                        gap: 10px;
                    ">
                        <button class="ads-confirm-no" style="
                            border: 1px solid #d9c9f5;
                            background: white;
                            color: #7135bd;
                            padding: 10px 18px;
                            border-radius: 22px;
                            cursor: pointer;
                        ">No</button>

                        <button class="ads-confirm-yes" style="
                            border: none;
                            background: #793dcc;
                            color: white;
                            padding: 10px 18px;
                            border-radius: 22px;
                            font-weight: bold;
                            cursor: pointer;
                        ">Yes</button>
                    </div>
                </div>
            `;

            document.body.appendChild(modal);
            this.confirmation = modal;

            modal.querySelector(".ads-confirm-no").addEventListener(
                "click",
                () => {
                    modal.remove();
                    this.confirmation = null;
                }
            );

            modal.querySelector(".ads-confirm-yes").addEventListener(
                "click",
                () => {
                    this._lastRewardEarned = false;
                    this.closeAd();
                }
            );
        }

        // -----------------------------
        // YouTube API
        // -----------------------------

        loadYouTubeAPI() {
            if (this.youtubeAPIReady) {
                this.createYouTubePlayer();
                return;
            }

            if (this.youtubeAPIRequested) {
                return;
            }

            this.youtubeAPIRequested = true;

            const previousCallback = window.onYouTubeIframeAPIReady;

            window.onYouTubeIframeAPIReady = () => {
                this.youtubeAPIReady = true;

                if (typeof previousCallback === "function") {
                    previousCallback();
                }

                this.createYouTubePlayer();
            };

            const script = document.createElement("script");

            script.src = "https://www.youtube.com/iframe_api";
            script.async = true;

            document.head.appendChild(script);
        }

        createYouTubePlayer() {
            if (
                !this.adOpen ||
                !this.overlay ||
                !window.YT ||
                this.areAdsDisabled()
            ) {
                return;
            }

            const iframe = this.overlay.querySelector(".ads-video");

            if (!iframe) {
                return;
            }

            try {
                this.player = new window.YT.Player(iframe, {
                    events: {
                        onStateChange: event => {
                            if (
                                event.data === window.YT.PlayerState.ENDED
                            ) {
                                this.onAdFinished();
                            }
                        }
                    }
                });
            } catch (error) {
                console.warn(
                    "Ads: Could not connect to the YouTube player.",
                    error
                );
            }
        }

        onAdFinished() {
            if (!this.adOpen) {
                return;
            }

            if (this.currentAdType === "Reward Ad") {
                this._lastRewardEarned = true;
            }

            this.closeAd();
        }
    }

const adsExtension = new AdsExtension();
Scratch.extensions.register(adsExtension);
})(Scratch);
