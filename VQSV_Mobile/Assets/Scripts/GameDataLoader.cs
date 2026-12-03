using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;

namespace VQSV
{
    public class PetData
    {
        public int id;
        public string name;
        public int element;
        public int hp;
        public int atk;
        public int def;
        public int spd;
        public int spriteId;
    }

    public class ItemData
    {
        public int id;
        public string category;
        public string name;
        public string description;
        public int price;
        public int power;
        public int iconIdx;
    }

    public class SkillData
    {
        public int id;
        public string name;
        public int element;
        public int power;
        public int maxUses;
        public int requiredLevel;
    }

    public class PortalData
    {
        public int fromMapId;
        public int x;
        public int y;
        public int toMapId;
        public int toX;
        public int toY;
        public string label;
    }

    public class NpcData
    {
        public int mapId;
        public int x;
        public int y;
        public string name;
        public int spriteId;
        public string dialog;
    }

    public class PartySlot
    {
        public int petId;
        public int level = 5;
        public int hp = 120;
        public int maxHp = 120;
        public int exp = 0;
        public int bonusAtk = 0;
    }

    public class InventorySlot
    {
        public int itemId;
        public int qty;
    }

    public class GameDataLoader : MonoBehaviour
    {
        public List<string> Chs { get; private set; } = new List<string>();
        public List<PetData> Pets { get; private set; } = new List<PetData>();
        public List<ItemData> Items { get; private set; } = new List<ItemData>();
        public List<SkillData> Skills { get; private set; } = new List<SkillData>();
        public List<PortalData> Portals { get; private set; } = new List<PortalData>();
        public List<NpcData> Npcs { get; private set; } = new List<NpcData>();
        public List<List<int>> ModInfo { get; private set; } = new List<List<int>>();
        public List<List<int>> SpriteTable { get; private set; } = new List<List<int>>();
        public List<int> MapIds { get; private set; } = new List<int>();

        private readonly Dictionary<string, Texture2D> texCache = new Dictionary<string, Texture2D>();
        private readonly Dictionary<string, object> jsonCache = new Dictionary<string, object>();
        private Dictionary<string, object> cloudEditedMaps = new Dictionary<string, object>();

        private string AssetUrl(string relPath)
        {
            string basePath = Application.streamingAssetsPath;
            if (!basePath.StartsWith("http", StringComparison.OrdinalIgnoreCase) &&
                !basePath.StartsWith("jar:", StringComparison.OrdinalIgnoreCase) &&
                !basePath.StartsWith("file://", StringComparison.OrdinalIgnoreCase))
            {
                basePath = "file:///" + basePath.Replace("\\", "/");
            }
            return $"{basePath}/assets/{relPath}";
        }

        public IEnumerator LoadTextAsset(string relPath, Action<string> callback)
        {
            using var req = UnityWebRequest.Get(AssetUrl(relPath));
            yield return req.SendWebRequest();
            callback?.Invoke(req.result == UnityWebRequest.Result.Success ? req.downloadHandler.text : null);
        }

        public IEnumerator LoadTexture(string relPath, Action<Texture2D> callback)
        {
            if (texCache.TryGetValue(relPath, out var cached) && cached != null)
            {
                callback?.Invoke(cached);
                yield break;
            }
            using var req = UnityWebRequest.Get(AssetUrl(relPath));
            yield return req.SendWebRequest();
            if (req.result == UnityWebRequest.Result.Success)
            {
                var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false);
                tex.filterMode = FilterMode.Point;
                tex.wrapMode = TextureWrapMode.Clamp;
                if (tex.LoadImage(req.downloadHandler.data))
                {
                    texCache[relPath] = tex;
                    callback?.Invoke(tex);
                    yield break;
                }
            }
            callback?.Invoke(null);
        }

        public IEnumerator LoadJson(string relPath, Action<object> callback)
        {
            if (jsonCache.TryGetValue(relPath, out var cached))
            {
                callback?.Invoke(cached);
                yield break;
            }
            string raw = null;
            yield return LoadTextAsset(relPath, s => raw = s);
            object parsed = raw != null ? MiniJson.Deserialize(raw) : null;
            if (parsed != null) jsonCache[relPath] = parsed;
            callback?.Invoke(parsed);
        }

        public IEnumerator InitializeBaseData()
        {
            object chsObj = null, dbObj = null, modInfoObj = null, spriteObj = null, mapIdxObj = null;
            yield return LoadJson("script/chs.json", o => chsObj = o);
            yield return LoadJson("script/db.json", o => dbObj = o);
            yield return LoadJson("mod/modInfo.json", o => modInfoObj = o);
            yield return LoadJson("script/sprite.json", o => spriteObj = o);
            yield return LoadJson("map/index.json", o => mapIdxObj = o);

            Chs.Clear();
            if (chsObj is List<object> chsList)
                foreach (var s in chsList) Chs.Add(s?.ToString() ?? "");

            ModInfo.Clear();
            if (modInfoObj is List<object> miList)
            {
                foreach (var row in miList)
                {
                    var r = new List<int>();
                    if (row is List<object> cols)
                        foreach (var c in cols) r.Add(Convert.ToInt32(c));
                    ModInfo.Add(r);
                }
            }

            SpriteTable.Clear();
            if (spriteObj is List<object> spList)
            {
                foreach (var row in spList)
                {
                    var r = new List<int>();
                    if (row is List<object> cols)
                        foreach (var c in cols) r.Add(Convert.ToInt32(c));
                    SpriteTable.Add(r);
                }
            }

            MapIds.Clear();
            if (mapIdxObj is List<object> mList)
            {
                foreach (var m in mList)
                {
                    if (m is Dictionary<string, object> d && d.TryGetValue("id", out var idObj))
                        MapIds.Add(Convert.ToInt32(idObj));
                }
            }

            Pets.Clear();
            Items.Clear();
            Skills.Clear();
            if (dbObj is List<object> tables && tables.Count >= 8)
            {
                // Pets (table 0)
                if (tables[0] is List<object> petRows)
                {
                    for (int i = 0; i < petRows.Count; i++)
                    {
                        var row = petRows[i] as List<object>;
                        if (row == null || row.Count < 18) continue;
                        int nameIdx = Convert.ToInt32(row[0]);
                        Pets.Add(new PetData
                        {
                            id = i,
                            name = nameIdx >= 0 && nameIdx < Chs.Count ? Chs[nameIdx] : $"Sủng vật #{i}",
                            element = Convert.ToInt32(row[1]),
                            hp = Math.Max(40, Convert.ToInt32(row[4]) * 10),
                            atk = Math.Max(8, Convert.ToInt32(row[5]) * 2),
                            def = Math.Max(6, Convert.ToInt32(row[6]) * 2),
                            spd = Math.Max(5, Convert.ToInt32(row[8]) * 3),
                            spriteId = Convert.ToInt32(row[17]),
                        });
                    }
                }

                // Skills (table 1)
                if (tables[1] is List<object> skillRows)
                {
                    for (int i = 0; i < skillRows.Count; i++)
                    {
                        var row = skillRows[i] as List<object>;
                        if (row == null || row.Count < 6) continue;
                        int nameIdx = Convert.ToInt32(row[1]);
                        Skills.Add(new SkillData
                        {
                            id = i,
                            element = Convert.ToInt32(row[0]),
                            name = nameIdx >= 0 && nameIdx < Chs.Count ? Chs[nameIdx] : $"Skill #{i}",
                            power = Convert.ToInt32(row[3]),
                            requiredLevel = Math.Max(1, Convert.ToInt32(row[4]) * 4 + 1),
                            maxUses = Math.Max(5, Convert.ToInt32(row[5])),
                        });
                    }
                }

                // Items (tables 3, 4, 6, 7)
                int nextItemId = 1;
                if (tables[3] is List<object> t3)
                {
                    foreach (List<object> row in t3)
                    {
                        int nIdx = Convert.ToInt32(row[0]);
                        int dIdx = Convert.ToInt32(row[2]);
                        int ic = Convert.ToInt32(row[1]);
                        Items.Add(new ItemData
                        {
                            id = nextItemId++,
                            category = "consumable",
                            name = nIdx < Chs.Count ? Chs[nIdx] : $"Vật phẩm #{nIdx}",
                            description = dIdx < Chs.Count ? Chs[dIdx] : "",
                            price = row.Count > 6 ? Convert.ToInt32(row[6]) : 50,
                            power = row.Count > 4 ? Convert.ToInt32(row[4]) : 20,
                            iconIdx = (ic >= 0 && ic < 56) ? ic : 32,
                        });
                    }
                }
                if (tables[4] is List<object> t4)
                {
                    foreach (List<object> row in t4)
                    {
                        int nIdx = Convert.ToInt32(row[0]);
                        int dIdx = Convert.ToInt32(row[2]);
                        int ic = Convert.ToInt32(row[1]);
                        Items.Add(new ItemData
                        {
                            id = nextItemId++,
                            category = "capture",
                            name = nIdx < Chs.Count ? Chs[nIdx] : $"Cầu bắt #{nIdx}",
                            description = dIdx < Chs.Count ? Chs[dIdx] : "",
                            price = row.Count > 6 ? Convert.ToInt32(row[6]) : 100,
                            power = row.Count > 3 ? Convert.ToInt32(row[3]) : 10,
                            iconIdx = (ic >= 0 && ic < 56) ? ic : 25,
                        });
                    }
                }
            }

            Portals.Clear();
            Portals.Add(new PortalData { fromMapId = 0, x = 10, y = 8, toMapId = 1, toX = 5, toY = 5, label = "Sang Map 1" });
            Npcs.Clear();
            Npcs.Add(new NpcData { mapId = 0, x = 8, y = 6, name = "Giáo Sư Hỏa Diệm", spriteId = 1, dialog = "Chào mừng đến Vương Quốc Sủng Vật Android!" });
        }

        public void ApplyCloudMods(Dictionary<string, object> mods)
        {
            if (mods == null) return;
            if (mods.TryGetValue("pets", out var petsObj) && petsObj is List<object> pList && pList.Count > 0)
            {
                Pets.Clear();
                foreach (Dictionary<string, object> d in pList)
                {
                    Pets.Add(new PetData
                    {
                        id = GetInt(d, "id"),
                        name = GetStr(d, "name", "Pet"),
                        element = GetInt(d, "element"),
                        hp = GetInt(d, "hp", 100),
                        atk = GetInt(d, "atk", 20),
                        def = GetInt(d, "def", 15),
                        spd = GetInt(d, "spd", 15),
                        spriteId = GetInt(d, "spriteId", 86),
                    });
                }
            }
            if (mods.TryGetValue("items", out var itemsObj) && itemsObj is List<object> iList && iList.Count > 0)
            {
                Items.Clear();
                foreach (Dictionary<string, object> d in iList)
                {
                    Items.Add(new ItemData
                    {
                        id = GetInt(d, "id"),
                        category = GetStr(d, "category", "consumable"),
                        name = GetStr(d, "name", "Item"),
                        description = GetStr(d, "description", ""),
                        price = GetInt(d, "price", 50),
                        power = GetInt(d, "power", 20),
                        iconIdx = GetInt(d, "iconIdx", 32),
                    });
                }
            }
            if (mods.TryGetValue("portals", out var porObj) && porObj is List<object> poList)
            {
                Portals.Clear();
                foreach (Dictionary<string, object> d in poList)
                {
                    Portals.Add(new PortalData
                    {
                        fromMapId = GetInt(d, "fromMapId"),
                        x = GetInt(d, "x"),
                        y = GetInt(d, "y"),
                        toMapId = GetInt(d, "toMapId"),
                        toX = GetInt(d, "toX", 5),
                        toY = GetInt(d, "toY", 5),
                        label = GetStr(d, "label", ""),
                    });
                }
            }
            if (mods.TryGetValue("npcs", out var npcObj) && npcObj is List<object> nList)
            {
                Npcs.Clear();
                foreach (Dictionary<string, object> d in nList)
                {
                    Npcs.Add(new NpcData
                    {
                        mapId = GetInt(d, "mapId"),
                        x = GetInt(d, "x"),
                        y = GetInt(d, "y"),
                        name = GetStr(d, "name", "NPC"),
                        spriteId = GetInt(d, "spriteId", 1),
                        dialog = GetStr(d, "dialog", "..."),
                    });
                }
            }
            if (mods.TryGetValue("editedMaps", out var emObj) && emObj is Dictionary<string, object> emDict)
            {
                cloudEditedMaps = emDict;
            }
        }

        public IEnumerator LoadMapJson(int mapId, Action<Dictionary<string, object>> callback)
        {
            string key = mapId.ToString();
            if (cloudEditedMaps != null && cloudEditedMaps.TryGetValue(key, out var edited) && edited is Dictionary<string, object> edDict)
            {
                callback?.Invoke(edDict);
                yield break;
            }
            object obj = null;
            yield return LoadJson($"map/map_{mapId}.json", o => obj = o);
            callback?.Invoke(obj as Dictionary<string, object>);
        }

        public static int GetInt(Dictionary<string, object> d, string k, int def = 0) =>
            d.TryGetValue(k, out var v) && v != null ? Convert.ToInt32(v) : def;

        public static string GetStr(Dictionary<string, object> d, string k, string def = "") =>
            d.TryGetValue(k, out var v) && v != null ? v.ToString() : def;
    }
}
