const mangayomiSources = [
    {
        "name": "Mediathek",
        "id": 604918273,
        "baseUrl": "https://mediathekviewweb.de",
        "lang": "de",
        "typeSource": "single",
        "iconUrl": "https://www.google.com/s2/favicons?sz=256&domain=mediathekviewweb.de",
        "dateFormat": "",
        "dateFormatLocale": "",
        "isNsfw": false,
        "hasCloudflare": false,
        "sourceCodeUrl": "https://raw.githubusercontent.com/Gamecrasher7/Mangayomi-ZDF-Co/refs/heads/main/javascript/anime/src/de/mediathek.js",
        "apiUrl": "https://mediathekviewweb.de/api/query",
        "version": "0.1.2",
        "isManga": false,
        "itemType": 1,
        "isFullData": false,
        "appMinVerReq": "0.5.0",
        "additionalParams": "",
        "sourceCodeLanguage": 1,
        "notes": ""
    }
];

// Werte entsprechen den Sendernamen in der MediathekViewWeb-Datenbank
const CHANNELS = ["ARD", "ZDF", "ARTE.DE", "3Sat", "BR", "HR", "MDR", "NDR", "RBB",
    "SR", "SWR", "WDR", "PHOENIX", "KiKA", "ONE", "ARD-alpha", "ZDF-tivi", "Funk.net"];
const SKIP = /audiodeskription|hörfassung|gebärdensprache|trailer/i;

class DefaultExtension extends MProvider {
    constructor() {
        super();
        this.client = new Client();
    }

    get supportsLatest() { return true; }

    async query(queries, offset, size, minMinutes) {
        const body = {
            queries: queries,
            sortBy: "timestamp",
            sortOrder: "desc",
            future: false,
            offset: offset,
            size: size,
            duration_min: minMinutes * 60
        };
        // Die API erwartet JSON mit Content-Type text/plain
        const res = await this.client.post(this.source.apiUrl,
            { "Content-Type": "text/plain" }, JSON.stringify(body));
        const json = JSON.parse(res.body);
        if (!json.result) throw new Error("API-Fehler: " + JSON.stringify(json.err));
        return json.result;
    }

    // Fasst einzelne Videos zu Sendungen (Sender + Thema) zusammen
    async shows(queries, page, minMinutes) {
        const size = 500;
        const result = await this.query(queries, (page - 1) * size, size, minMinutes);
        const seen = {};
        const list = [];
        for (const item of result.results) {
            if (CHANNELS.indexOf(item.channel) === -1 || SKIP.test(item.title)) continue;
            const link = encodeURIComponent(item.channel) + "|" + encodeURIComponent(item.topic);
            if (seen[link]) continue;
            seen[link] = true;
            list.push({ name: item.topic + " (" + item.channel + ")", imageUrl: this.source.iconUrl, link: link });
        }
        return { list: list, hasNextPage: page * size < result.queryInfo.totalResults };
    }

    // Die API kennt keine Beliebtheit: hier neue Sendungen ab 40 Minuten
    async getPopular(page) {
        return await this.shows([], page, 40);
    }

    async getLatestUpdates(page) {
        return await this.shows([], page, 5);
    }

    async search(query, page, filters) {
        const queries = [];
        if (query) queries.push({ fields: ["topic", "title"], query: query });
        if (filters && filters.length && filters[0].state > 0) {
            queries.push({ fields: ["channel"], query: filters[0].values[filters[0].state].value });
        }
        return await this.shows(queries, page, 5);
    }

    async getDetail(url) {
        const parts = url.split("/").pop().split("|");
        const channel = decodeURIComponent(parts[0]);
        const topic = decodeURIComponent(parts[1]);
        const result = await this.query([
            { fields: ["channel"], query: channel },
            { fields: ["topic"], query: topic }
        ], 0, 1000, 2);

        const seen = {};
        const chapters = [];
        let description = "";
        for (const item of result.results) {
            if (item.channel !== channel || item.topic !== topic || SKIP.test(item.title)) continue;
            const key = item.title + "|" + item.duration;
            if (seen[key]) continue;
            seen[key] = true;
            if (!description) description = item.description || "";
            chapters.push({
                name: item.title,
                url: JSON.stringify({
                    hd: item.url_video_hd,
                    sd: item.url_video,
                    low: item.url_video_low,
                    sub: item.url_subtitle
                }),
                dateUpload: String(item.timestamp * 1000)
            });
        }
        return {
            name: topic,
            imageUrl: this.source.iconUrl,
            description: description,
            author: channel,
            genre: [channel],
            status: 5,
            link: url,
            chapters: chapters
        };
    }

    async getVideoList(url) {
        const data = JSON.parse(url);
        const subtitles = data.sub ? [{ file: data.sub, label: "Deutsch" }] : [];
        const videos = [["HD", data.hd], ["Mittel", data.sd], ["Niedrig", data.low]]
            .filter(v => v[1])
            .map(v => ({ url: v[1], originalUrl: v[1], quality: v[0], subtitles: subtitles }));
        if (!videos.length) throw new Error("Kein Video verfügbar");
        return videos;
    }

    getFilterList() {
        const values = [["Alle", ""]].concat(CHANNELS.map(c => [c, c]))
            .map(v => ({ type_name: "SelectOption", name: v[0], value: v[1] }));
        return [{ type_name: "SelectFilter", name: "Sender", state: 0, values: values }];
    }

    getSourcePreferences() { return []; }
}
