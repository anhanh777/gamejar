using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace VQSV
{
    public class LoadedSprite
    {
        public int spriteId;
        public List<int> parts = new List<int>();
        public List<List<int>> frames = new List<List<int>>();
        public List<Texture2D> images = new List<Texture2D>();
    }

    public static class PixelRenderer
    {
        // J2ME transform indices mapped from j.java f[] = [0, 5, 3, 6, 2, 4, 1, 7]
        private static readonly int[] J2ME_TRANS = { 0, 5, 3, 6, 2, 4, 1, 7 };
        private static readonly Dictionary<int, LoadedSprite> spriteCache = new Dictionary<int, LoadedSprite>();
        private static readonly Dictionary<string, Texture2D> frameTexCache = new Dictionary<string, Texture2D>();
        private static readonly Dictionary<int, Texture2D> itemIconCache = new Dictionary<int, Texture2D>();
        public static int[,] LastCollisionGrid { get; private set; }

        public static Texture2D CropItemIcon(Texture2D sheet, int iconIdx)
        {
            if (sheet == null) return null;
            int safe = Mathf.Clamp(iconIdx, 0, 55);
            if (itemIconCache.TryGetValue(safe, out var cached) && cached != null) return cached;
            int sx = (safe % 8) * 14;
            int syTop = (safe / 8) * 14;
            var tex = new Texture2D(14, 14, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Point;
            tex.wrapMode = TextureWrapMode.Clamp;
            for (int py = 0; py < 14; py++)
            {
                for (int px = 0; px < 14; px++)
                {
                    Color c = sheet.GetPixel(sx + px, sheet.height - 1 - (syTop + py));
                    tex.SetPixel(px, 13 - py, c);
                }
            }
            tex.Apply(false);
            itemIconCache[safe] = tex;
            return tex;
        }

        public static IEnumerator LoadSprite(GameDataLoader loader, int spriteId, Action<LoadedSprite> callback)
        {
            if (spriteCache.TryGetValue(spriteId, out var cached))
            {
                callback?.Invoke(cached);
                yield break;
            }
            if (spriteId < 0 || spriteId >= loader.SpriteTable.Count)
            {
                callback?.Invoke(null);
                yield break;
            }
            var entry = loader.SpriteTable[spriteId];
            if (entry.Count < 2 || entry[0] < 0)
            {
                callback?.Invoke(null);
                yield break;
            }

            int sprJsonId = entry[0];
            object sprObj = null;
            yield return loader.LoadJson($"spr/spr_{sprJsonId}.json", o => sprObj = o);
            if (!(sprObj is Dictionary<string, object> dict))
            {
                callback?.Invoke(null);
                yield break;
            }

            var spr = new LoadedSprite { spriteId = spriteId };
            if (dict.TryGetValue("parts", out var pObj) && pObj is List<object> pList)
                foreach (var v in pList) spr.parts.Add(Convert.ToInt32(v));

            if (dict.TryGetValue("frames", out var fObj) && fObj is List<object> fList)
            {
                foreach (var fr in fList)
                {
                    var row = new List<int>();
                    if (fr is List<object> cols)
                        foreach (var c in cols) row.Add(Convert.ToInt32(c));
                    spr.frames.Add(row);
                }
            }

            for (int i = 1; i < entry.Count; i++)
            {
                Texture2D tex = null;
                yield return loader.LoadTexture($"img/img_{entry[i]}.png", t => tex = t);
                spr.images.Add(tex);
            }

            spriteCache[spriteId] = spr;
            callback?.Invoke(spr);
        }

        public static Texture2D RenderSpriteFrameTexture(LoadedSprite spr, int frameIdx, bool flipX = false, int boxSize = 96)
        {
            if (spr == null || spr.frames.Count == 0) return null;
            int safeFrame = Mathf.Abs(frameIdx) % spr.frames.Count;
            string key = $"{spr.spriteId}_{safeFrame}_{(flipX ? 1 : 0)}_{boxSize}";
            if (frameTexCache.TryGetValue(key, out var cached) && cached != null) return cached;

            var tex = new Texture2D(boxSize, boxSize, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Point;
            tex.wrapMode = TextureWrapMode.Clamp;
            var clear = new Color32[boxSize * boxSize];
            tex.SetPixels32(clear);

            int anchorX = boxSize / 2;
            int anchorY = boxSize - 12; // top-down Y for sprite feet
            var pieces = spr.frames[safeFrame];
            for (int i = 0; i + 3 < pieces.Count; i += 4)
            {
                int partIdx = pieces[i];
                int ox = pieces[i + 1];
                int oy = pieces[i + 2];
                int trans = pieces[i + 3];
                int b = partIdx * 5;
                if (b + 4 >= spr.parts.Count) continue;

                int imgSlot = spr.parts[b];
                int sx = spr.parts[b + 1];
                int sy = spr.parts[b + 2];
                int sw = spr.parts[b + 3];
                int sh = spr.parts[b + 4];
                if (imgSlot < 0 || imgSlot >= spr.images.Count) continue;
                var src = spr.images[imgSlot];
                if (src == null || sw <= 0 || sh <= 0) continue;

                int dx = anchorX + ox;
                int dyTop = anchorY + oy;
                BlitRegion(src, sx, sy, sw, sh, trans, tex, dx, dyTop);
            }

            if (flipX)
            {
                var orig = tex.GetPixels32();
                var flipped = new Color32[orig.Length];
                for (int y = 0; y < boxSize; y++)
                {
                    for (int x = 0; x < boxSize; x++)
                    {
                        flipped[y * boxSize + (boxSize - 1 - x)] = orig[y * boxSize + x];
                    }
                }
                tex.SetPixels32(flipped);
            }

            tex.Apply(false);
            frameTexCache[key] = tex;
            return tex;
        }

        public static IEnumerator BuildMapTexture(GameDataLoader loader, int mapId, Action<Texture2D, int, int, int> callback)
        {
            Dictionary<string, object> mapDict = null;
            yield return loader.LoadMapJson(mapId, d => mapDict = d);
            if (mapDict == null)
            {
                callback?.Invoke(null, 0, 0, 16);
                yield break;
            }

            int tilesetId = GameDataLoader.GetInt(mapDict, "tilesetId");
            int mapW = GameDataLoader.GetInt(mapDict, "width", 20);
            int mapH = GameDataLoader.GetInt(mapDict, "height", 20);
            int ts = GameDataLoader.GetInt(mapDict, "tileSize", 16);
            if (ts <= 0) ts = 16;

            object modObj = null;
            yield return loader.LoadJson($"mod/mod_{tilesetId}.json", o => modObj = o);
            var tiles = new List<(int slot, int x, int y, int w, int h)>();
            if (modObj is List<object> tList)
            {
                foreach (Dictionary<string, object> td in tList)
                {
                    tiles.Add((
                        GameDataLoader.GetInt(td, "imgSlot"),
                        GameDataLoader.GetInt(td, "x"),
                        GameDataLoader.GetInt(td, "y"),
                        GameDataLoader.GetInt(td, "w"),
                        GameDataLoader.GetInt(td, "h")
                    ));
                }
            }

            var images = new List<Texture2D>();
            if (tilesetId >= 0 && tilesetId < loader.ModInfo.Count)
            {
                foreach (int imgId in loader.ModInfo[tilesetId])
                {
                    Texture2D t = null;
                    yield return loader.LoadTexture($"img/img_{imgId}.png", tex => t = tex);
                    images.Add(t);
                }
            }

            int pxW = mapW * ts;
            int pxH = mapH * ts;
            var outTex = new Texture2D(pxW, pxH, TextureFormat.RGBA32, false);
            outTex.filterMode = FilterMode.Point;
            outTex.wrapMode = TextureWrapMode.Clamp;

            var bg = new Color32[pxW * pxH];
            var fill = new Color32(15, 23, 42, 255);
            for (int i = 0; i < bg.Length; i++) bg[i] = fill;
            outTex.SetPixels32(bg);

            if (mapDict.TryGetValue("layers", out var lObj) && lObj is List<object> layers)
            {
                LastCollisionGrid = new int[mapH, mapW];
                for (int layerIdx = 0; layerIdx < layers.Count; layerIdx++)
                {
                    if (!(layers[layerIdx] is Dictionary<string, object> layer)) continue;
                    int lType = GameDataLoader.GetInt(layer, "type");

                    // Record collision/terrain attribute from layer 0 (0=ground, 1=path, 2=wall/water) without drawing it
                    if (layerIdx == 0)
                    {
                        if (layer.TryGetValue("grid", out var cgObj) && cgObj is List<object> cgrid)
                        {
                            for (int ty = 0; ty < Math.Min(mapH, cgrid.Count); ty++)
                            {
                                if (!(cgrid[ty] is List<object> crow)) continue;
                                for (int tx = 0; tx < Math.Min(mapW, crow.Count); tx++)
                                    LastCollisionGrid[ty, tx] = Convert.ToInt32(crow[tx]);
                            }
                        }
                        continue;
                    }

                    if ((lType == 0 || lType == 1) && layer.TryGetValue("grid", out var gObj) && gObj is List<object> grid)
                    {
                        for (int ty = 0; ty < Math.Min(mapH, grid.Count); ty++)
                        {
                            if (!(grid[ty] is List<object> row)) continue;
                            for (int tx = 0; tx < Math.Min(mapW, row.Count); tx++)
                            {
                                int val = Convert.ToInt32(row[tx]);
                                if (val == -1) continue;
                                int tileIdx = lType == 0 ? val : (val & 0xFFF);
                                int transIdx = lType == 0 ? 0 : ((val & 0x7000) >> 12);
                                if (tileIdx < 0 || tileIdx >= tiles.Count) continue;
                                var tile = tiles[tileIdx];
                                int slot = lType == 0 ? 0 : tile.slot;
                                if (slot < 0 || slot >= images.Count || images[slot] == null) continue;
                                BlitRegion(images[slot], tile.x, tile.y, tile.w, tile.h, transIdx, outTex, tx * ts, ty * ts);
                            }
                        }
                    }
                    else if (layer.TryGetValue("objects", out var oObj) && oObj is List<object> objs)
                    {
                        foreach (Dictionary<string, object> obj in objs)
                        {
                            int ox = GameDataLoader.GetInt(obj, "x");
                            int oy = GameDataLoader.GetInt(obj, "y");
                            if (oy < 0) continue;
                            int tileIdx = GameDataLoader.GetInt(obj, "tileIdx");
                            int transIdx = GameDataLoader.GetInt(obj, "transform");
                            if (tileIdx < 0 || tileIdx >= tiles.Count) continue;
                            var tile = tiles[tileIdx];
                            if (tile.slot < 0 || tile.slot >= images.Count || images[tile.slot] == null) continue;
                            BlitRegion(images[tile.slot], tile.x, tile.y, tile.w, tile.h, transIdx, outTex, ox * ts, oy * ts);
                        }
                    }
                }
            }

            outTex.Apply(false);
            callback?.Invoke(outTex, mapW, mapH, ts);
        }

        private static void BlitRegion(Texture2D src, int sx, int syTop, int sw, int sh, int transIdx, Texture2D dst, int dx, int dyTop)
        {
            if (src == null || dst == null || sw <= 0 || sh <= 0) return;
            if (sx < 0 || syTop < 0 || sx + sw > src.width || syTop + sh > src.height) return;

            int t = (transIdx >= 0 && transIdx < J2ME_TRANS.Length) ? J2ME_TRANS[transIdx] : 0;
            bool rotated = t >= 4;
            int dw = rotated ? sh : sw;
            int dh = rotated ? sw : sh;

            for (int py = 0; py < dh; py++)
            {
                int dstYTop = dyTop + py;
                int dstY = dst.height - 1 - dstYTop;
                if (dstY < 0 || dstY >= dst.height) continue;

                for (int px = 0; px < dw; px++)
                {
                    int dstX = dx + px;
                    if (dstX < 0 || dstX >= dst.width) continue;

                    int u, v;
                    switch (t)
                    {
                        case 1: u = px; v = sh - 1 - py; break; // flip Y
                        case 2: u = sw - 1 - px; v = py; break; // flip X
                        case 3: u = sw - 1 - px; v = sh - 1 - py; break; // rot 180
                        case 4: u = sw - 1 - py; v = sh - 1 - px; break; // mirror rot 270
                        case 5: u = py; v = sh - 1 - px; break; // rot 90
                        case 6: u = sw - 1 - py; v = px; break; // rot 270
                        case 7: u = py; v = px; break; // mirror rot 90
                        default: u = px; v = py; break;
                    }

                    int srcX = sx + u;
                    int srcY = src.height - 1 - (syTop + v);
                    Color c = src.GetPixel(srcX, srcY);
                    if (c.a <= 0.05f) continue;
                    if (c.a >= 0.99f) dst.SetPixel(dstX, dstY, c);
                    else
                    {
                        Color bg = dst.GetPixel(dstX, dstY);
                        dst.SetPixel(dstX, dstY, Color.Lerp(bg, c, c.a));
                    }
                }
            }
        }
    }
}
