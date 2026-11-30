import {gzipSync} from "fflate";
import {describe, expect, it} from "vitest";
import {extractTextFileFromGzip} from "@/lib/zip";
import {runConverter} from "@/converters/index";
import {myAnimeListConverter} from "@/converters/myanimelist";
import {ApiProviderType, MediaType, Status} from "@/lib/mylists-schema";


describe("myAnimeListConverter", () => {
    it("collapses multi-season MAL anime & split cours into single TMDB shows, routes anime movies to Movies, and maps manga 1:1", () => {
        const animeXml = `<?xml version="1.0" encoding="UTF-8" ?>
        <myanimelist>
          <anime>
            <series_animedb_id>31964</series_animedb_id>
            <series_title><![CDATA[Boku no Hero Academia]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>13</my_watched_episodes>
            <my_score>8</my_score>
            <my_status>Completed</my_status>
            <my_times_watched>1</my_times_watched>
            <my_comments><![CDATA[Great start.]]></my_comments>
            <my_tags><![CDATA[favorites]]></my_tags>
          </anime>
          <anime>
            <series_animedb_id>33486</series_animedb_id>
            <series_title><![CDATA[Boku no Hero Academia 2nd Season]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>25</my_watched_episodes>
            <my_score>9</my_score>
            <my_status>Completed</my_status>
            <my_times_watched>0</my_times_watched>
          </anime>
          <anime>
            <series_animedb_id>36456</series_animedb_id>
            <series_title><![CDATA[Boku no Hero Academia 3rd Season]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>10</my_watched_episodes>
            <my_score>0</my_score>
            <my_status>Watching</my_status>
            <my_times_watched>0</my_times_watched>
          </anime>
          <anime>
            <series_animedb_id>38408</series_animedb_id>
            <series_title><![CDATA[Boku no Hero Academia 4th Season]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>0</my_watched_episodes>
            <my_score>0</my_score>
            <my_status>Plan to Watch</my_status>
            <my_times_watched>0</my_times_watched>
          </anime>
          <anime>
            <series_animedb_id>35760</series_animedb_id>
            <series_title><![CDATA[Shingeki no Kyojin Season 3]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>12</my_watched_episodes>
            <my_score>8</my_score>
            <my_status>Completed</my_status>
            <my_times_watched>0</my_times_watched>
          </anime>
          <anime>
            <series_animedb_id>38524</series_animedb_id>
            <series_title><![CDATA[Shingeki no Kyojin Season 3 Part 2]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>10</my_watched_episodes>
            <my_score>10</my_score>
            <my_status>Completed</my_status>
            <my_times_watched>1</my_times_watched>
          </anime>
          <anime>
            <series_animedb_id>199</series_animedb_id>
            <series_title><![CDATA[Sen to Chihiro no Kamikakushi]]></series_title>
            <series_type>Movie</series_type>
            <my_watched_episodes>1</my_watched_episodes>
            <my_score>10</my_score>
            <my_status>Completed</my_status>
            <my_times_watched>2</my_times_watched>
          </anime>
        </myanimelist>`;

        const mangaXml = `<?xml version="1.0" encoding="UTF-8" ?>
        <myanimelist>
          <manga>
            <manga_mangadb_id>2</manga_mangadb_id>
            <manga_title><![CDATA[Berserk]]></manga_title>
            <my_read_chapters>376</my_read_chapters>
            <my_score>10</my_score>
            <my_status>Reading</my_status>
            <my_times_read>1</my_times_read>
            <my_comments><![CDATA[Peak manga.]]></my_comments>
          </manga>
        </myanimelist>`;

        // Simulate real .xml.gz export decompression for anime list
        const gzBytes = gzipSync(new TextEncoder().encode(animeXml));
        const animeFile = extractTextFileFromGzip(gzBytes, "animelist_123.xml.gz");

        const result = runConverter(myAnimeListConverter, [
            animeFile,
            { name: "mangalist_123.xml", path: "mangalist_123.xml", content: mangaXml },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({
            [MediaType.MOVIES]: 1,
            [MediaType.ANIME]: 2,
            [MediaType.MANGA]: 1,
        });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Sen to Chihiro no Kamikakushi",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "129",
                status: Status.COMPLETED,
                rating: 10,
                redo: 2,
            },
            {
                mediaType: MediaType.ANIME,
                mediaName: "Boku no Hero Academia",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "65930",
                status: Status.IN_PROGRESS,
                rating: 8.5,
                favorite: true,
                comment: "Great start.",
                firstWatchProgress: 48,
                seasons: [
                    { season: 1, redo: 1, rating: 8 },
                    { season: 2, redo: 0, rating: 9 },
                    { season: 3, redo: 0, rating: null },
                ],
            },
            {
                mediaType: MediaType.ANIME,
                mediaName: "Shingeki no Kyojin Season 3",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1429",
                status: Status.COMPLETED,
                rating: 9,
                firstWatchProgress: 22,
                seasons: [
                    { season: 3, redo: 1, rating: 9 },
                ],
            },
            {
                mediaType: MediaType.MANGA,
                mediaName: "Berserk",
                externalApiSource: ApiProviderType.MANGA,
                externalApiId: "2",
                status: Status.IN_PROGRESS,
                rating: 10,
                comment: "Peak manga.",
                currentChapter: 376,
                redo: 1,
            },
        ]);
    });

    it("deduplicates overlapping MAL exports without double-counting episodes and preserves <3 in comments", () => {
        const xml = `<?xml version="1.0" encoding="UTF-8" ?>
        <myanimelist>
          <anime>
            <series_animedb_id>31964</series_animedb_id>
            <series_title lang="en"><![CDATA[Boku no Hero Academia]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>10</my_watched_episodes>
            <my_score>0</my_score>
            <my_status>Watching</my_status>
            <my_times_watched>0</my_times_watched>
            <my_comments/>
          </anime>
          <anime>
            <series_animedb_id>31964</series_animedb_id>
            <series_title><![CDATA[Boku no Hero Academia]]></series_title>
            <series_type>TV</series_type>
            <my_watched_episodes>13</my_watched_episodes>
            <my_score>9</my_score>
            <my_status>Completed</my_status>
            <my_times_watched>0</my_times_watched>
            <my_comments><![CDATA[I <3 this show > everything!]]></my_comments>
          </anime>
        </myanimelist>`;

        const result = runConverter(myAnimeListConverter, [
            { name: "animelist.xml", path: "animelist.xml", content: xml },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.ANIME,
                mediaName: "Boku no Hero Academia",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "65930",
                status: Status.COMPLETED,
                rating: 9,
                comment: "I <3 this show > everything!",
                firstWatchProgress: 13,
                seasons: [{ season: 1, redo: 0, rating: 9 }],
            },
        ]);
    });
});
