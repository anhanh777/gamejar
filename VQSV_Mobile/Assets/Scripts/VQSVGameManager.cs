using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace VQSV
{
    public class VQSVGameManager : MonoBehaviour
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Bootstrap()
        {
            if (FindAnyObjectByType<VQSVGameManager>() != null) return;
            var go = new GameObject("VQSV_GameManager");
            DontDestroyOnLoad(go);
            go.AddComponent<VQSVGameManager>();
        }

        private GameDataLoader loader;
        private SupabaseService supa;
        private OnlineRoomService online;

        // Player state
        private int mapId = 0;
        private int playerX = 7;
        private int playerY = 7;
        private string direction = "down";
        private int gold = 1500;
        private int eggs = 1;
        private readonly List<PartySlot> party = new List<PartySlot>();
        private readonly List<InventorySlot> inventory = new List<InventorySlot>();

        // Map & sprites
        private int mapW = 23, mapH = 23, tileSize = 16;
        private LoadedSprite playerSpr, npcSpr, allyPetSpr, enemyPetSpr, fxSpr;
        private Texture2D menuBgTex, itemSheetTex;
        private int animTick;
        private string toastMsg = "";
        private float toastTimer = 0f;

        // Battle state
        private bool inBattle = false;
        private PetData enemyPet;
        private int enemyLevel = 3;
        private int enemyHp = 60, enemyMaxHp = 60;
        private string battleLog = "";
        private float fxTimer = 0f;

        // UI references
        private Font uiFont;
        private Canvas rootCanvas;
        private GameObject loginPanel, overworldPanel, battlePanel, modalPanel, npcDialogPanel, battleMainGrid, battleSubPanel;
        private InputField userInput, passInput, chatInput;
        private Text loginStatusText, hudTitleText, hudGoldText, toastText, battleLogText, enemyInfoText, allyInfoText, npcDialogText;
        private RectTransform mapContainerRect, mapContentRect, playerActorRect, battleSubContent;
        private RawImage mapRawImage, playerRawImage, allyBattleImg, enemyBattleImg, fxBattleImg;
        private Image enemyHpFill, allyHpFill;
        private RectTransform modalBodyRect;
        private Text modalTitleText;
        private readonly List<GameObject> dynamicWorldMarkers = new List<GameObject>();
        private string activeModal = "";

        private static readonly Dictionary<int, int> ElementSkillSprites = new Dictionary<int, int>
        {
            { 0, 262 }, { 1, 265 }, { 2, 264 }, { 3, 266 }, { 4, 267 }, { 5, 268 }, { 6, 263 }
        };

        private IEnumerator Start()
        {
            Screen.orientation = ScreenOrientation.LandscapeLeft;
            Application.targetFrameRate = 60;

            loader = gameObject.AddComponent<GameDataLoader>();
            supa = gameObject.AddComponent<SupabaseService>();
            online = gameObject.AddComponent<OnlineRoomService>();
            uiFont = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if (uiFont == null) uiFont = Font.CreateDynamicFontFromOSFont("Arial", 20);

            BuildUI();
            loginStatusText.text = "Đang tải tài nguyên game...";

            yield return loader.InitializeBaseData();
            yield return loader.LoadTexture("tex/menu.png", t => { menuBgTex = t; });
            yield return loader.LoadTexture("img/img_810.png", t => { itemSheetTex = t; });
            yield return PixelRenderer.LoadSprite(loader, 0, s => playerSpr = s);
            yield return PixelRenderer.LoadSprite(loader, 1, s => npcSpr = s);

            if (menuBgTex != null && loginPanel != null)
            {
                var bg = loginPanel.transform.Find("PosterFrame/MenuBg")?.GetComponent<RawImage>();
                if (bg != null) bg.texture = menuBgTex;
            }

            // Sync latest Web Studio mods from Supabase
            loginStatusText.text = "Đang đồng bộ dữ liệu từ Web Studio (Supabase)...";
            yield return supa.FetchModsFromCloud((mods, err) =>
            {
                if (mods != null)
                {
                    loader.ApplyCloudMods(mods);
                    loginStatusText.text = $"Đã đồng bộ ({loader.Pets.Count} Pet, {loader.Items.Count} Vật phẩm). Sẵn sàng!";
                }
                else
                {
                    loginStatusText.text = "Dùng dữ liệu gốc (chưa xuất bản mod lên Cloud). Sẵn sàng!";
                }
            });

            ResetNewSave();
            StartCoroutine(AnimLoop());
            StartCoroutine(OnlinePresenceLoop());
        }

        private void ResetNewSave()
        {
            mapId = 0; playerX = 7; playerY = 7; gold = 1500; eggs = 1;
            party.Clear();
            party.Add(new PartySlot { petId = 0, level = 5, hp = 120, maxHp = 120, exp = 0 });
            if (loader.Pets.Count > 4)
                party.Add(new PartySlot { petId = 4, level = 5, hp = 135, maxHp = 135, exp = 0 });
            inventory.Clear();
            inventory.Add(new InventorySlot { itemId = 1, qty = 5 });
            if (loader.Items.Count > 18)
                inventory.Add(new InventorySlot { itemId = 19, qty = 3 });
        }

        private IEnumerator AnimLoop()
        {
            while (true)
            {
                animTick = (animTick + 1) % 1000;
                if (playerSpr != null && playerRawImage != null)
                {
                    int off = direction == "down" ? 0 : direction == "up" ? 2 : 4;
                    bool flip = direction == "right";
                    playerRawImage.texture = PixelRenderer.RenderSpriteFrameTexture(playerSpr, off + (animTick % 2), flip, 64);
                }
                if (inBattle)
                {
                    if (enemyPetSpr != null && enemyBattleImg != null)
                        enemyBattleImg.texture = PixelRenderer.RenderSpriteFrameTexture(enemyPetSpr, animTick % 4, false, 96);
                    if (allyPetSpr != null && allyBattleImg != null)
                        allyBattleImg.texture = PixelRenderer.RenderSpriteFrameTexture(allyPetSpr, animTick % 4, true, 96);
                    if (fxTimer > 0f && fxSpr != null && fxBattleImg != null)
                    {
                        fxBattleImg.gameObject.SetActive(true);
                        fxBattleImg.texture = PixelRenderer.RenderSpriteFrameTexture(fxSpr, animTick, false, 128);
                    }
                    else if (fxBattleImg != null)
                    {
                        fxBattleImg.gameObject.SetActive(false);
                    }
                }
                yield return new WaitForSeconds(0.18f);
            }
        }

        private IEnumerator OnlinePresenceLoop()
        {
            while (true)
            {
                yield return new WaitForSeconds(3f);
                if (overworldPanel.activeSelf && supa.IsLoggedIn && !inBattle)
                {
                    yield return online.SyncPresenceAndFetch(supa, mapId, playerX, playerY, RefreshWorldMarkers);
                    if (activeModal == "chat") RenderModalContent();
                }
            }
        }

        private void Update()
        {
            if (toastTimer > 0f)
            {
                toastTimer -= Time.deltaTime;
                if (toastTimer <= 0f && toastText != null) toastText.transform.parent.gameObject.SetActive(false);
            }
            if (fxTimer > 0f) fxTimer -= Time.deltaTime;

            if (!overworldPanel.activeSelf || inBattle || modalPanel.activeSelf) return;
#if ENABLE_INPUT_SYSTEM
            var kb = Keyboard.current;
            if (kb != null)
            {
                if (kb.upArrowKey.wasPressedThisFrame || kb.wKey.wasPressedThisFrame) MovePlayer(0, -1, "up");
                else if (kb.downArrowKey.wasPressedThisFrame || kb.sKey.wasPressedThisFrame) MovePlayer(0, 1, "down");
                else if (kb.leftArrowKey.wasPressedThisFrame || kb.aKey.wasPressedThisFrame) MovePlayer(-1, 0, "left");
                else if (kb.rightArrowKey.wasPressedThisFrame || kb.dKey.wasPressedThisFrame) MovePlayer(1, 0, "right");
                else if (kb.enterKey.wasPressedThisFrame || kb.spaceKey.wasPressedThisFrame) InteractNearby();
            }
#else
            if (Input.GetKeyDown(KeyCode.UpArrow) || Input.GetKeyDown(KeyCode.W)) MovePlayer(0, -1, "up");
            else if (Input.GetKeyDown(KeyCode.DownArrow) || Input.GetKeyDown(KeyCode.S)) MovePlayer(0, 1, "down");
            else if (Input.GetKeyDown(KeyCode.LeftArrow) || Input.GetKeyDown(KeyCode.A)) MovePlayer(-1, 0, "left");
            else if (Input.GetKeyDown(KeyCode.RightArrow) || Input.GetKeyDown(KeyCode.D)) MovePlayer(1, 0, "right");
            else if (Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.Space)) InteractNearby();
#endif
        }

        private void ShowToast(string msg)
        {
            toastMsg = msg;
            toastTimer = 2.4f;
            if (toastText != null)
            {
                toastText.text = msg;
                toastText.transform.parent.gameObject.SetActive(true);
            }
        }

        private void EnterOverworld()
        {
            loginPanel.SetActive(false);
            overworldPanel.SetActive(true);
            battlePanel.SetActive(false);
            StartCoroutine(LoadCurrentMap());
        }

        private float CurrentMapScale()
        {
            float viewW = mapContainerRect != null ? mapContainerRect.rect.width : 1280f;
            float baseW = Mathf.Max(1f, mapW * tileSize);
            return Mathf.Max(3.6f, viewW / baseW);
        }

        private IEnumerator LoadCurrentMap()
        {
            ShowToast($"Đang tải Khu vực #{mapId}...");
            yield return PixelRenderer.BuildMapTexture(loader, mapId, (tex, w, h, ts) =>
            {
                mapW = w; mapH = h; tileSize = ts;
                if (tex != null && mapRawImage != null)
                {
                    mapRawImage.texture = tex;
                    float scale = CurrentMapScale();
                    mapContentRect.sizeDelta = new Vector2(w * ts * scale, h * ts * scale);
                    UpdateCameraAndPlayerPos();
                    RefreshWorldMarkers();
                }
            });
            UpdateHud();
        }

        private void UpdateHud()
        {
            int titleIdx = 384 + mapId;
            string mapName = (titleIdx >= 0 && titleIdx < loader.Chs.Count) ? loader.Chs[titleIdx] : $"Khu vực #{mapId}";
            hudTitleText.text = $"{mapName} ({playerX},{playerY})";
            hudGoldText.text = $"{gold}G · {(supa.IsLoggedIn ? "Online: " + supa.Username : "Offline")}";
        }

        private void UpdateCameraAndPlayerPos()
        {
            float scale = CurrentMapScale();
            float px = (playerX + 0.5f) * tileSize * scale;
            float pyTop = (playerY + 1f) * tileSize * scale;
            playerActorRect.anchoredPosition = new Vector2(px, -pyTop);

            Vector2 viewSize = mapContainerRect.rect.size;
            Vector2 contentSize = mapContentRect.sizeDelta;
            float camX = Mathf.Clamp(px - viewSize.x * 0.5f, 0f, Mathf.Max(0f, contentSize.x - viewSize.x));
            float camY = Mathf.Clamp(pyTop - viewSize.y * 0.5f, 0f, Mathf.Max(0f, contentSize.y - viewSize.y));
            mapContentRect.anchoredPosition = new Vector2(-camX, camY);
        }

        private void RefreshWorldMarkers()
        {
            foreach (var go in dynamicWorldMarkers) Destroy(go);
            dynamicWorldMarkers.Clear();
            float scale = CurrentMapScale();

            foreach (var p in loader.Portals)
            {
                if (p.fromMapId != mapId) continue;
                var m = CreateBadgeMarker(new Color(0.05f, 0.38f, 0.47f, 0.75f), "Cổng", new Vector2((p.x + 0.5f) * tileSize * scale, -(p.y + 0.5f) * tileSize * scale), null, true);
                dynamicWorldMarkers.Add(m);
            }
            foreach (var n in loader.Npcs)
            {
                if (n.mapId != mapId) continue;
                var npcTex = npcSpr != null ? PixelRenderer.RenderSpriteFrameTexture(npcSpr, 0, false, 64) : null;
                var m = CreateBadgeMarker(new Color(0.98f, 0.8f, 0.08f, 0.9f), n.name, new Vector2((n.x + 0.5f) * tileSize * scale, -(n.y + 0.5f) * tileSize * scale), npcTex, false);
                dynamicWorldMarkers.Add(m);
            }
            foreach (var rp in online.RemotePlayers)
            {
                if (rp.mapId != mapId) continue;
                var rpTex = playerSpr != null ? PixelRenderer.RenderSpriteFrameTexture(playerSpr, 0, false, 64) : null;
                var m = CreateBadgeMarker(new Color(0.13f, 0.77f, 0.37f, 0.95f), rp.username, new Vector2((rp.x + 0.5f) * tileSize * scale, -(rp.y + 0.5f) * tileSize * scale), rpTex, false);
                dynamicWorldMarkers.Add(m);
            }
        }

        private GameObject CreateBadgeMarker(Color col, string label, Vector2 pos, Texture2D spriteTex, bool isPortal)
        {
            var go = new GameObject("Marker_" + label);
            go.transform.SetParent(mapContentRect, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = new Vector2(0, 1);
            rt.anchorMax = new Vector2(0, 1);
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.sizeDelta = spriteTex != null ? new Vector2(72, 72) : new Vector2(42, 42);
            rt.anchoredPosition = pos;
            if (spriteTex != null)
            {
                var raw = go.AddComponent<RawImage>();
                raw.texture = spriteTex;
            }
            else
            {
                var img = go.AddComponent<Image>();
                img.sprite = isPortal ? UITheme.CircleSprite : UITheme.RoundedSprite;
                img.color = col;
                if (isPortal) AddOutline(go, new Color(0.48f, 0.91f, 0.93f, 0.95f));
            }

            var txtGo = new GameObject("Label");
            txtGo.transform.SetParent(go.transform, false);
            var trt = txtGo.AddComponent<RectTransform>();
            trt.anchoredPosition = new Vector2(0, 26);
            trt.sizeDelta = new Vector2(140, 24);
            var t = txtGo.AddComponent<Text>();
            t.font = uiFont;
            t.fontSize = 14;
            t.alignment = TextAnchor.MiddleCenter;
            t.color = Color.white;
            t.text = label;
            return go;
        }

        private bool CanEnterTile(int x, int y)
        {
            var grid = PixelRenderer.LastCollisionGrid;
            if (grid == null) return true;
            if (y < 0 || x < 0 || y >= grid.GetLength(0) || x >= grid.GetLength(1)) return false;
            return grid[y, x] != 2;
        }

        private void MovePlayer(int dx, int dy, string dir)
        {
            if (npcDialogPanel != null && npcDialogPanel.activeSelf) return;
            direction = dir;
            int nx = Mathf.Clamp(playerX + dx, 0, Math.Max(0, mapW - 1));
            int ny = Mathf.Clamp(playerY + dy, 0, Math.Max(0, mapH - 1));

            foreach (var p in loader.Portals)
            {
                if (p.fromMapId == mapId && p.x == nx && p.y == ny)
                {
                    mapId = p.toMapId; playerX = p.toX; playerY = p.toY;
                    StartCoroutine(LoadCurrentMap());
                    return;
                }
            }

            if (!CanEnterTile(nx, ny))
            {
                UpdateHud();
                return;
            }

            bool moved = (nx != playerX || ny != playerY);
            playerX = nx; playerY = ny;
            UpdateCameraAndPlayerPos();
            UpdateHud();

            if (moved && UnityEngine.Random.value < 0.12f)
            {
                StartWildBattle();
            }
        }

        private void InteractNearby()
        {
            if (npcDialogPanel != null && npcDialogPanel.activeSelf)
            {
                npcDialogPanel.SetActive(false);
                return;
            }
            foreach (var n in loader.Npcs)
            {
                if (n.mapId == mapId && Math.Abs(n.x - playerX) + Math.Abs(n.y - playerY) <= 1)
                {
                    if (npcDialogPanel != null && npcDialogText != null)
                    {
                        npcDialogText.text = $"{n.name}:\n\"{n.dialog}\"";
                        npcDialogPanel.SetActive(true);
                    }
                    else ShowToast($"{n.name}: {n.dialog}");
                    return;
                }
            }
            ShowToast("Không có NPC ở gần.");
        }

        private void StartWildBattle()
        {
            if (loader.Pets.Count == 0 || party.Count == 0) return;
            inBattle = true;
            CloseBattleSubPicker();
            enemyPet = loader.Pets[UnityEngine.Random.Range(0, Math.Min(loader.Pets.Count, 35))];
            enemyLevel = UnityEngine.Random.Range(2, 7);
            enemyMaxHp = Mathf.Max(45, Mathf.RoundToInt(enemyPet.hp * enemyLevel / 10f));
            enemyHp = enemyMaxHp;
            battleLog = $"{enemyPet.name} hoang dã (Lv.{enemyLevel}) xuất hiện!";

            overworldPanel.SetActive(false);
            battlePanel.SetActive(true);
            RefreshBattleUI();

            StartCoroutine(PixelRenderer.LoadSprite(loader, enemyPet.spriteId, s => enemyPetSpr = s));
            var allyInfo = FindPet(party[0].petId);
            if (allyInfo != null)
                StartCoroutine(PixelRenderer.LoadSprite(loader, allyInfo.spriteId, s => allyPetSpr = s));
        }

        private PetData FindPet(int id) => loader.Pets.Find(p => p.id == id) ?? (loader.Pets.Count > 0 ? loader.Pets[0] : null);
        private ItemData FindItem(int id) => loader.Items.Find(i => i.id == id);

        private void RefreshBattleUI()
        {
            var allySlot = party[0];
            var allyInfo = FindPet(allySlot.petId);
            enemyInfoText.text = $"{enemyPet.name}  Lv.{enemyLevel}   ({enemyHp}/{enemyMaxHp})";
            enemyHpFill.fillAmount = Mathf.Clamp01((float)enemyHp / Math.Max(1, enemyMaxHp));
            allyInfoText.text = $"{allyInfo?.name ?? "Pet"}  Lv.{allySlot.level}   ({allySlot.hp}/{allySlot.maxHp})";
            allyHpFill.fillAmount = Mathf.Clamp01((float)allySlot.hp / Math.Max(1, allySlot.maxHp));
            battleLogText.text = battleLog;
        }

        private void CastAttackOrSkill(SkillData skill = null)
        {
            if (!inBattle) return;
            var allySlot = party[0];
            var allyInfo = FindPet(allySlot.petId);
            int el = skill != null ? skill.element : (allyInfo?.element ?? 0);
            int fxId = ElementSkillSprites.TryGetValue(el, out var sid) ? sid : 262;
            StartCoroutine(PixelRenderer.LoadSprite(loader, fxId, s => { fxSpr = s; fxTimer = 0.7f; }));

            int pwr = skill != null ? Math.Max(60, skill.power) : 75;
            int atk = (allyInfo?.atk ?? 20) + allySlot.level * 3 + allySlot.bonusAtk;
            int dmg = Mathf.Max(14, Mathf.RoundToInt(atk * pwr / 65f + UnityEngine.Random.Range(0, 10)));
            enemyHp = Mathf.Max(0, enemyHp - dmg);

            if (enemyHp == 0)
            {
                int rwGold = enemyLevel * 25;
                int rwExp = enemyLevel * 35;
                gold += rwGold;
                allySlot.exp += rwExp;
                bool lvUp = false;
                while (allySlot.exp >= allySlot.level * 50)
                {
                    allySlot.exp -= allySlot.level * 50;
                    allySlot.level++;
                    allySlot.maxHp += 18;
                    allySlot.hp = allySlot.maxHp;
                    lvUp = true;
                }
                EndBattle(lvUp ? $"Thắng! +{rwGold}G · LÊN CẤP Lv.{allySlot.level}!" : $"Thắng {enemyPet.name}! +{rwGold}G, +{rwExp}EXP");
                return;
            }

            int eDmg = Mathf.Max(4, enemyLevel * 3);
            allySlot.hp = Mathf.Max(1, allySlot.hp - eDmg);
            battleLog = $"{allyInfo?.name} dùng {(skill != null ? skill.name : "Tấn công")} gây {dmg} ST! Địch phản công {eDmg} ST.";
            RefreshBattleUI();
        }

        private void TryCaptureEnemy(InventorySlot chosen = null)
        {
            var slot = chosen ?? inventory.Find(s => FindItem(s.itemId)?.category == "capture");
            if (slot == null)
            {
                battleLog = "Hết cầu bắt sủng vật! Hãy mua thêm ở Shop.";
                RefreshBattleUI();
                return;
            }
            var item = FindItem(slot.itemId);
            slot.qty--;
            if (slot.qty <= 0) inventory.Remove(slot);

            float powerBonus = (item?.power ?? 10) / 100f;
            float chance = Mathf.Min(0.95f, 0.45f + powerBonus + (1f - (float)enemyHp / enemyMaxHp) * 0.45f);
            if (UnityEngine.Random.value < chance)
            {
                party.Add(new PartySlot { petId = enemyPet.id, level = enemyLevel, hp = enemyMaxHp, maxHp = enemyMaxHp, exp = 0 });
                EndBattle($"Thu phục thành công {enemyPet.name}!");
            }
            else
            {
                battleLog = $"Ném {item?.name ?? "cầu"} nhưng {enemyPet.name} thoát ra!";
                RefreshBattleUI();
            }
        }

        private void UseHealInBattle(InventorySlot chosen = null)
        {
            var slot = chosen ?? inventory.Find(s => FindItem(s.itemId)?.category == "consumable");
            if (slot == null)
            {
                battleLog = "Hết thuốc hồi máu!";
                RefreshBattleUI();
                return;
            }
            var item = FindItem(slot.itemId);
            slot.qty--;
            if (slot.qty <= 0) inventory.Remove(slot);
            int heal = Mathf.Max(30, (item?.power ?? 20) * 2);
            party[0].hp = Mathf.Min(party[0].maxHp, party[0].hp + heal);
            battleLog = $"Dùng {item?.name}, hồi {heal} HP!";
            RefreshBattleUI();
        }

        private void CloseBattleSubPicker()
        {
            if (battleSubPanel != null) battleSubPanel.SetActive(false);
            if (battleMainGrid != null) battleMainGrid.SetActive(true);
        }

        private void OpenBattleSubPicker(string mode)
        {
            if (battleSubContent == null || battleSubPanel == null || battleMainGrid == null) return;
            foreach (Transform c in battleSubContent) Destroy(c.gameObject);
            battleMainGrid.SetActive(false);
            battleSubPanel.SetActive(true);

            if (mode == "skills")
            {
                var info = FindPet(party[0].petId);
                int el = info?.element ?? 0;
                var list = loader.Skills.FindAll(s => s.element == el && s.power > 0);
                if (list.Count == 0) list = loader.Skills.GetRange(0, Math.Min(4, loader.Skills.Count));
                for (int i = 0; i < Math.Min(4, list.Count); i++)
                {
                    var sk = list[i];
                    var b = CreateBtn(battleSubContent, $"{sk.name} (ST {sk.power})", new Color(0.15f, 0.20f, 0.29f, 1f), () =>
                    {
                        CloseBattleSubPicker();
                        CastAttackOrSkill(sk);
                    });
                    b.gameObject.AddComponent<LayoutElement>().preferredHeight = 42;
                }
            }
            else if (mode == "capture" || mode == "heal")
            {
                string cat = mode == "capture" ? "capture" : "consumable";
                var items = inventory.FindAll(s => FindItem(s.itemId)?.category == cat);
                if (items.Count == 0)
                {
                    battleLog = mode == "capture" ? "Hết cầu bắt sủng vật!" : "Hết thuốc hồi máu!";
                    CloseBattleSubPicker();
                    RefreshBattleUI();
                    return;
                }
                foreach (var sl in items)
                {
                    var slotRef = sl;
                    var it = FindItem(sl.itemId);
                    var b = CreateBtn(battleSubContent, $"{it?.name} (x{sl.qty})", new Color(0.15f, 0.20f, 0.29f, 1f), () =>
                    {
                        CloseBattleSubPicker();
                        if (mode == "capture") TryCaptureEnemy(slotRef);
                        else UseHealInBattle(slotRef);
                    });
                    b.gameObject.AddComponent<LayoutElement>().preferredHeight = 42;
                }
            }
            else if (mode == "switch")
            {
                for (int i = 0; i < party.Count; i++)
                {
                    int idx = i;
                    var p = party[i];
                    var info = FindPet(p.petId);
                    var b = CreateBtn(battleSubContent, $"{info?.name} Lv.{p.level} ({p.hp}/{p.maxHp})", idx == 0 ? new Color(0.25f, 0.30f, 0.38f, 0.6f) : new Color(0.15f, 0.20f, 0.29f, 1f), () =>
                    {
                        if (idx == 0) return;
                        var chosen = party[idx]; party.RemoveAt(idx); party.Insert(0, chosen);
                        if (info != null) StartCoroutine(PixelRenderer.LoadSprite(loader, info.spriteId, s => allyPetSpr = s));
                        battleLog = $"Đổi sang {info?.name}!";
                        CloseBattleSubPicker();
                        RefreshBattleUI();
                    });
                    b.gameObject.AddComponent<LayoutElement>().preferredHeight = 42;
                }
            }
        }

        private void EndBattle(string msg)
        {
            inBattle = false;
            battlePanel.SetActive(false);
            overworldPanel.SetActive(true);
            UpdateHud();
            ShowToast(msg);
            SaveToCloudIfLoggedIn();
        }

        private void SaveToCloudIfLoggedIn()
        {
            if (!supa.IsLoggedIn) return;
            var saveDict = SerializeSave();
            StartCoroutine(supa.SavePlayerProgress(saveDict, ok =>
            {
                if (ok) ShowToast("Đã lưu tiến trình lên Cloud!");
            }));
        }

        private Dictionary<string, object> SerializeSave()
        {
            var pList = new List<object>();
            foreach (var p in party)
                pList.Add(new Dictionary<string, object> {
                    { "petId", p.petId }, { "level", p.level }, { "hp", p.hp }, { "maxHp", p.maxHp }, { "exp", p.exp }, { "bonusAtk", p.bonusAtk }
                });
            var iList = new List<object>();
            foreach (var it in inventory)
                iList.Add(new Dictionary<string, object> { { "itemId", it.itemId }, { "qty", it.qty } });

            return new Dictionary<string, object>
            {
                { "mapId", mapId }, { "x", playerX }, { "y", playerY }, { "gold", gold }, { "eggs", eggs },
                { "party", pList }, { "inventory", iList }
            };
        }

        private void ApplySave(Dictionary<string, object> d)
        {
            if (d == null) return;
            mapId = GameDataLoader.GetInt(d, "mapId", 0);
            playerX = GameDataLoader.GetInt(d, "x", 7);
            playerY = GameDataLoader.GetInt(d, "y", 7);
            gold = GameDataLoader.GetInt(d, "gold", 1500);
            eggs = GameDataLoader.GetInt(d, "eggs", 1);
            if (d.TryGetValue("party", out var po) && po is List<object> pl && pl.Count > 0)
            {
                party.Clear();
                foreach (Dictionary<string, object> ps in pl)
                    party.Add(new PartySlot
                    {
                        petId = GameDataLoader.GetInt(ps, "petId"),
                        level = GameDataLoader.GetInt(ps, "level", 5),
                        hp = GameDataLoader.GetInt(ps, "hp", 100),
                        maxHp = GameDataLoader.GetInt(ps, "maxHp", 100),
                        exp = GameDataLoader.GetInt(ps, "exp"),
                        bonusAtk = GameDataLoader.GetInt(ps, "bonusAtk")
                    });
            }
            if (d.TryGetValue("inventory", out var io) && io is List<object> il)
            {
                inventory.Clear();
                foreach (Dictionary<string, object> islot in il)
                    inventory.Add(new InventorySlot { itemId = GameDataLoader.GetInt(islot, "itemId"), qty = GameDataLoader.GetInt(islot, "qty", 1) });
            }
        }

        private void OpenModal(string kind)
        {
            activeModal = kind;
            modalPanel.SetActive(true);
            RenderModalContent();
        }

        private void RenderModalContent()
        {
            foreach (Transform c in modalBodyRect) Destroy(c.gameObject);
            if (activeModal == "bag")
            {
                modalTitleText.text = $"Đội hình ({party.Count}) & Túi đồ ({inventory.Count})";
                for (int i = 0; i < party.Count; i++)
                {
                    int idx = i;
                    var p = party[i];
                    var info = FindPet(p.petId);
                    AddModalRow($"{info?.name} (Lv.{p.level}) — HP {p.hp}/{p.maxHp}", idx == 0 ? "Đang ra" : "Đổi ra", () =>
                    {
                        if (idx == 0) return;
                        var chosen = party[idx]; party.RemoveAt(idx); party.Insert(0, chosen);
                        RenderModalContent();
                    }, idx > 0);
                }
                foreach (var slot in new List<InventorySlot>(inventory))
                {
                    var it = FindItem(slot.itemId);
                    if (it == null) continue;
                    var ic = PixelRenderer.CropItemIcon(itemSheetTex, it.iconIdx);
                    AddModalRow($"{it.name} (x{slot.qty})", it.category == "consumable" ? "Dùng" : "", () =>
                    {
                        if (it.category != "consumable") return;
                        party[0].hp = Mathf.Min(party[0].maxHp, party[0].hp + Math.Max(30, it.power * 2));
                        slot.qty--; if (slot.qty <= 0) inventory.Remove(slot);
                        RenderModalContent();
                    }, it.category == "consumable", ic);
                }
            }
            else if (activeModal == "upgrade")
            {
                modalTitleText.text = $"Nâng cấp & Tiến hóa ({gold}G)";
                var p = party[0]; var info = FindPet(p.petId);
                AddModalRow($"{info?.name} Lv.{p.level} · HP {p.maxHp} · Bonus ATK +{p.bonusAtk}", "+15 HP (150G)", () =>
                {
                    if (gold < 150) { ShowToast("Không đủ Vàng!"); return; }
                    gold -= 150; p.maxHp += 15; p.hp += 15; RenderModalContent(); UpdateHud();
                }, true);
                AddModalRow("Cường hóa Tấn công", "+5 ATK (200G)", () =>
                {
                    if (gold < 200) { ShowToast("Không đủ Vàng!"); return; }
                    gold -= 200; p.bonusAtk += 5; RenderModalContent(); UpdateHud();
                }, true);
                var nextEvo = loader.Pets.Find(x => x.id > p.petId && x.element == (info?.element ?? 0));
                if (nextEvo != null)
                {
                    AddModalRow($"Tiến hóa → {nextEvo.name}", "Tiến hóa (500G)", () =>
                    {
                        if (gold < 500) { ShowToast("Cần 500G!"); return; }
                        gold -= 500; p.petId = nextEvo.id; p.maxHp += 45; p.hp = p.maxHp; p.bonusAtk += 8;
                        ShowToast($"Tiến hóa thành {nextEvo.name}!");
                        RenderModalContent(); UpdateHud();
                    }, true);
                }
                AddModalRow($"Trứng Sủng Vật (Có: {eggs})", "Ấp Trứng", () =>
                {
                    if (eggs <= 0) { ShowToast("Hết trứng!"); return; }
                    eggs--;
                    var hatched = loader.Pets[UnityEngine.Random.Range(0, Math.Min(loader.Pets.Count, 40))];
                    party.Add(new PartySlot { petId = hatched.id, level = 3, hp = hatched.hp, maxHp = hatched.hp });
                    ShowToast($"Nở ra {hatched.name}!");
                    RenderModalContent();
                }, true);
            }
            else if (activeModal == "shop")
            {
                modalTitleText.text = $"Cửa hàng ({gold}G)";
                foreach (var it in loader.Items)
                {
                    if (it.category != "consumable" && it.category != "capture") continue;
                    var ic = PixelRenderer.CropItemIcon(itemSheetTex, it.iconIdx);
                    AddModalRow($"{it.name} — {it.price}G", "Mua", () =>
                    {
                        if (gold < it.price) { ShowToast("Không đủ Vàng!"); return; }
                        gold -= it.price;
                        var ex = inventory.Find(s => s.itemId == it.id);
                        if (ex != null) ex.qty++; else inventory.Add(new InventorySlot { itemId = it.id, qty = 1 });
                        ShowToast($"Đã mua {it.name}!");
                        RenderModalContent(); UpdateHud();
                    }, true, ic);
                }
            }
            else if (activeModal == "maps")
            {
                modalTitleText.text = $"Chọn Bản Đồ ({loader.MapIds.Count} khu vực)";
                foreach (int mid in loader.MapIds)
                {
                    int targetId = mid;
                    int tIdx = 384 + mid;
                    string mName = (tIdx >= 0 && tIdx < loader.Chs.Count) ? loader.Chs[tIdx] : $"Khu vực #{mid}";
                    AddModalRow($"Map #{mid} — {mName}", mid == mapId ? "Đang ở đây" : "Đi tới", () =>
                    {
                        if (targetId == mapId) return;
                        mapId = targetId; playerX = 5; playerY = 5;
                        activeModal = ""; modalPanel.SetActive(false);
                        StartCoroutine(LoadCurrentMap());
                    }, true);
                }
            }
            else if (activeModal == "chat")
            {
                modalTitleText.text = $"Online Map #{mapId} ({online.RemotePlayers.Count + 1} người)";
                foreach (var msg in online.ChatMessages)
                    AddModalRow($"{msg.username}: {msg.message}", "", null, false);
                var row = new GameObject("ChatInputRow");
                row.transform.SetParent(modalBodyRect, false);
                row.AddComponent<LayoutElement>().preferredHeight = 46;
                var hlg = row.AddComponent<HorizontalLayoutGroup>();
                hlg.spacing = 8;
                chatInput = CreateInput(row.transform, "Nhập tin nhắn...", false);
                chatInput.gameObject.AddComponent<LayoutElement>().flexibleWidth = 1;
                CreateBtn(row.transform, "Gửi", new Color(0.98f, 0.45f, 0.09f, 1f), () =>
                {
                    if (!supa.IsLoggedIn) { ShowToast("Cần đăng nhập để Chat!"); return; }
                    StartCoroutine(online.SendChatMessage(supa, chatInput.text, () =>
                    {
                        chatInput.text = "";
                        StartCoroutine(online.SyncPresenceAndFetch(supa, mapId, playerX, playerY, RenderModalContent));
                    }));
                }).gameObject.AddComponent<LayoutElement>().preferredWidth = 100;
            }
        }

        private void AddModalRow(string text, string btnLabel, Action onClick, bool showBtn, Texture2D iconTex = null)
        {
            var row = new GameObject("Row");
            row.transform.SetParent(modalBodyRect, false);
            row.AddComponent<LayoutElement>().preferredHeight = 52;
            var rImg = row.AddComponent<Image>();
            rImg.sprite = UITheme.RoundedSprite;
            rImg.type = Image.Type.Sliced;
            rImg.color = new Color(0.15f, 0.20f, 0.29f, 0.96f);
            AddOutline(row, new Color(0.20f, 0.26f, 0.36f, 0.8f));
            var hlg = row.AddComponent<HorizontalLayoutGroup>();
            hlg.padding = new RectOffset(12, 12, 6, 6);
            hlg.spacing = 12;

            if (iconTex != null)
            {
                var icGo = new GameObject("Icon");
                icGo.transform.SetParent(row.transform, false);
                icGo.AddComponent<LayoutElement>().preferredWidth = 40;
                var raw = icGo.AddComponent<RawImage>();
                raw.texture = iconTex;
            }

            var tGo = new GameObject("Text");
            tGo.transform.SetParent(row.transform, false);
            tGo.AddComponent<LayoutElement>().flexibleWidth = 1;
            var t = tGo.AddComponent<Text>();
            t.font = uiFont; t.fontSize = 16; t.color = new Color(0.97f, 0.98f, 0.99f, 1f); t.alignment = TextAnchor.MiddleLeft;
            t.text = text;

            if (showBtn)
            {
                var b = CreateBtn(row.transform, btnLabel, new Color(0.98f, 0.45f, 0.09f, 1f), onClick);
                b.gameObject.AddComponent<LayoutElement>().preferredWidth = 136;
            }
        }

        // ==================== PROCEDURAL LANDSCAPE UI ====================
        private void BuildUI()
        {
            if (FindAnyObjectByType<EventSystem>() == null)
            {
                var es = new GameObject("EventSystem");
                es.AddComponent<EventSystem>();
                var inputModType = Type.GetType("UnityEngine.InputSystem.UI.InputSystemUIInputModule, Unity.InputSystem");
                if (inputModType != null) es.AddComponent(inputModType);
                else es.AddComponent<StandaloneInputModule>();
            }

            var cGo = new GameObject("VQSV_Canvas");
            rootCanvas = cGo.AddComponent<Canvas>();
            rootCanvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = cGo.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 720);
            scaler.matchWidthOrHeight = 0.5f;
            cGo.AddComponent<GraphicRaycaster>();

            BuildLoginPanel(cGo.transform);
            BuildOverworldPanel(cGo.transform);
            BuildBattlePanel(cGo.transform);
            BuildModalPanel(cGo.transform);

            // Toast banner
            var tBox = CreatePanel(cGo.transform, "Toast", new Vector2(0.25f, 0.86f), new Vector2(0.75f, 0.94f), new Color(0.06f, 0.09f, 0.16f, 0.92f));
            toastText = CreateText(tBox.transform, "", 18, Color.yellow, TextAnchor.MiddleCenter);
            tBox.SetActive(false);

            loginPanel.SetActive(true);
            overworldPanel.SetActive(false);
            battlePanel.SetActive(false);
            modalPanel.SetActive(false);
        }

        private void BuildLoginPanel(Transform parent)
        {
            loginPanel = CreatePanel(parent, "LoginPanel", Vector2.zero, Vector2.one, new Color(0.05f, 0.08f, 0.15f, 1f));

            // Left: Crisp 3:4 menu.png poster (never stretched!)
            var bgFrame = CreatePanel(loginPanel.transform, "PosterFrame", new Vector2(0.04f, 0.08f), new Vector2(0.42f, 0.92f), new Color(0.08f, 0.12f, 0.22f, 0.7f));
            AddOutline(bgFrame, new Color(0.96f, 0.62f, 0.04f, 0.8f));
            var bgGo = new GameObject("MenuBg");
            bgGo.transform.SetParent(bgFrame.transform, false);
            var bgrt = bgGo.AddComponent<RectTransform>();
            bgrt.anchorMin = new Vector2(0.03f, 0.03f); bgrt.anchorMax = new Vector2(0.97f, 0.97f);
            bgrt.offsetMin = Vector2.zero; bgrt.offsetMax = Vector2.zero;
            var raw = bgGo.AddComponent<RawImage>();
            raw.color = Color.white;
            var fit = bgGo.AddComponent<AspectRatioFitter>();
            fit.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            fit.aspectRatio = 0.75f; // 240x320

            // Right: Auth Card
            var card = CreatePanel(loginPanel.transform, "AuthCard", new Vector2(0.46f, 0.10f), new Vector2(0.95f, 0.90f), new Color(0.08f, 0.12f, 0.22f, 0.96f));
            AddOutline(card, new Color(0.96f, 0.62f, 0.04f, 0.85f));
            var vlg = card.AddComponent<VerticalLayoutGroup>();
            vlg.padding = new RectOffset(28, 28, 24, 24);
            vlg.spacing = 14;

            CreateText(card.transform, "VƯƠNG QUỐC SỦNG VẬT - ANDROID ONLINE", 22, new Color(0.99f, 0.88f, 0.28f, 1f), TextAnchor.MiddleCenter)
                .gameObject.AddComponent<LayoutElement>().preferredHeight = 40;
            loginStatusText = CreateText(card.transform, "Đang khởi tạo...", 15, Color.cyan, TextAnchor.MiddleCenter);
            loginStatusText.gameObject.AddComponent<LayoutElement>().preferredHeight = 32;

            userInput = CreateInput(card.transform, "Tên tài khoản (vd: anhhung01)", false);
            userInput.gameObject.AddComponent<LayoutElement>().preferredHeight = 48;
            passInput = CreateInput(card.transform, "Mật khẩu (tối thiểu 6 ký tự)", true);
            passInput.gameObject.AddComponent<LayoutElement>().preferredHeight = 48;

            var btnRow = new GameObject("AuthBtns");
            btnRow.transform.SetParent(card.transform, false);
            btnRow.AddComponent<LayoutElement>().preferredHeight = 52;
            var hlg = btnRow.AddComponent<HorizontalLayoutGroup>();
            hlg.spacing = 12;

            CreateBtn(btnRow.transform, "Đăng nhập", new Color(0.98f, 0.45f, 0.09f, 1f), () =>
            {
                loginStatusText.text = "Đang đăng nhập...";
                StartCoroutine(supa.SignIn(userInput.text, passInput.text, (ok, msg) =>
                {
                    loginStatusText.text = msg;
                    if (ok)
                    {
                        StartCoroutine(supa.LoadPlayerSave(save =>
                        {
                            ApplySave(save);
                            EnterOverworld();
                        }));
                    }
                }));
            });
            CreateBtn(btnRow.transform, "Đăng ký", new Color(0.2f, 0.4f, 0.75f, 1f), () =>
            {
                loginStatusText.text = "Đang tạo tài khoản...";
                StartCoroutine(supa.SignUp(userInput.text, passInput.text, (ok, msg) =>
                {
                    loginStatusText.text = msg;
                    if (ok)
                    {
                        SaveToCloudIfLoggedIn();
                        EnterOverworld();
                    }
                }));
            });

            CreateBtn(card.transform, "Chơi ngay (Chế độ Khách / Offline)", new Color(0.22f, 0.28f, 0.38f, 1f), EnterOverworld)
                .gameObject.AddComponent<LayoutElement>().preferredHeight = 46;
        }

        private void BuildOverworldPanel(Transform parent)
        {
            overworldPanel = CreatePanel(parent, "OverworldPanel", Vector2.zero, Vector2.one, new Color(0.03f, 0.05f, 0.09f, 1f));

            // Map Viewport (Full Screen)
            var vp = CreatePanel(overworldPanel.transform, "MapViewport", Vector2.zero, Vector2.one, Color.black);
            vp.AddComponent<RectMask2D>();
            mapContainerRect = vp.GetComponent<RectTransform>();

            var contentGo = new GameObject("MapContent");
            contentGo.transform.SetParent(vp.transform, false);
            mapContentRect = contentGo.AddComponent<RectTransform>();
            mapContentRect.anchorMin = new Vector2(0, 1);
            mapContentRect.anchorMax = new Vector2(0, 1);
            mapContentRect.pivot = new Vector2(0, 1);
            mapRawImage = contentGo.AddComponent<RawImage>();

            // Player Sprite Actor
            var pGo = new GameObject("PlayerActor");
            pGo.transform.SetParent(contentGo.transform, false);
            playerActorRect = pGo.AddComponent<RectTransform>();
            playerActorRect.anchorMin = new Vector2(0, 1);
            playerActorRect.anchorMax = new Vector2(0, 1);
            playerActorRect.pivot = new Vector2(0.5f, 0f);
            playerActorRect.sizeDelta = new Vector2(84, 84);
            playerRawImage = pGo.AddComponent<RawImage>();

            // Top HUD Bar (.retro-hud style from Web)
            var hud = CreatePanel(overworldPanel.transform, "TopHUD", new Vector2(0, 0.91f), new Vector2(1, 1), new Color(0.06f, 0.09f, 0.16f, 0.91f), false);
            hudTitleText = CreateText(hud.transform, "Khu vực #0", 17, new Color(0.97f, 0.98f, 0.99f, 1f), TextAnchor.MiddleLeft);
            hudTitleText.rectTransform.anchorMin = new Vector2(0.02f, 0);
            hudTitleText.rectTransform.anchorMax = new Vector2(0.55f, 1);

            hudGoldText = CreateText(hud.transform, "1500G", 17, new Color(0.99f, 0.88f, 0.28f, 1f), TextAnchor.MiddleRight);
            hudGoldText.rectTransform.anchorMin = new Vector2(0.56f, 0);
            hudGoldText.rectTransform.anchorMax = new Vector2(0.98f, 1);

            // Bottom Docked Action Bar (.world-menu style from Web)
            var dock = CreatePanel(overworldPanel.transform, "WorldMenuDock", new Vector2(0, 0), new Vector2(1, 0.105f), new Color(0.06f, 0.10f, 0.16f, 0.96f), false);
            CreatePanel(dock.transform, "DockBorder", new Vector2(0, 0.96f), new Vector2(1, 1), new Color(0.25f, 0.32f, 0.42f, 1f), false);
            var dockNav = CreatePanel(dock.transform, "DockNav", new Vector2(0.01f, 0.10f), new Vector2(0.99f, 0.90f), new Color(0, 0, 0, 0), false);
            var hNav = dockNav.AddComponent<HorizontalLayoutGroup>();
            hNav.spacing = 8;
            var okBtn = CreateBtn(dockNav.transform, "Tương tác (OK)", new Color(0.99f, 0.73f, 0.45f, 1f), InteractNearby);
            okBtn.GetComponentInChildren<Text>().color = new Color(0.21f, 0.10f, 0.05f, 1f);
            CreateBtn(dockNav.transform, "Túi đồ", new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenModal("bag"));
            CreateBtn(dockNav.transform, "Sủng vật", new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenModal("upgrade"));
            CreateBtn(dockNav.transform, "Cửa hàng", new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenModal("shop"));
            CreateBtn(dockNav.transform, "Bản đồ", new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenModal("maps"));
            CreateBtn(dockNav.transform, "Chat & Lưu", new Color(0.15f, 0.20f, 0.29f, 1f), () =>
            {
                if (supa.IsLoggedIn) SaveToCloudIfLoggedIn();
                OpenModal("chat");
            });

            // LEFT COMPACT ROUNDED D-PAD (Above the bottom dock!)
            var dpad = CreatePanel(overworldPanel.transform, "LeftDPad", new Vector2(0.02f, 0.13f), new Vector2(0.18f, 0.43f), new Color(0, 0, 0, 0), false);
            var hub = CreatePanel(dpad.transform, "Hub", new Vector2(0.36f, 0.36f), new Vector2(0.64f, 0.64f), new Color(0.06f, 0.09f, 0.16f, 0.72f), false);
            hub.GetComponent<Image>().sprite = UITheme.CircleSprite;
            AddHoldDirBtn(dpad.transform, "▲", new Vector2(0.34f, 0.66f), new Vector2(0.66f, 1f), () => MovePlayer(0, -1, "up"));
            AddHoldDirBtn(dpad.transform, "▼", new Vector2(0.34f, 0f), new Vector2(0.66f, 0.34f), () => MovePlayer(0, 1, "down"));
            AddHoldDirBtn(dpad.transform, "◀", new Vector2(0f, 0.34f), new Vector2(0.34f, 0.66f), () => MovePlayer(-1, 0, "left"));
            AddHoldDirBtn(dpad.transform, "▶", new Vector2(0.66f, 0.34f), new Vector2(1f, 0.66f), () => MovePlayer(1, 0, "right"));

            // RIGHT COMPACT ENCOUNTER CIRCLE BUTTON (Above the bottom dock!)
            var rpad = CreatePanel(overworldPanel.transform, "RightActionPad", new Vector2(0.86f, 0.13f), new Vector2(0.98f, 0.34f), new Color(0, 0, 0, 0), false);
            CreateCircleBtn(rpad.transform, "Gặp Quái", new Vector2(0f, 0f), new Vector2(1f, 1f), new Color(0.98f, 0.45f, 0.09f, 0.92f), StartWildBattle);

            // NPC Dialog Box (.npc-dialog style from Web)
            npcDialogPanel = CreatePanel(overworldPanel.transform, "NpcDialog", new Vector2(0.18f, 0.13f), new Vector2(0.82f, 0.36f), new Color(0.06f, 0.09f, 0.16f, 0.96f));
            AddOutline(npcDialogPanel, new Color(0.98f, 0.80f, 0.08f, 0.95f));
            npcDialogText = CreateText(npcDialogPanel.transform, "", 17, Color.white, TextAnchor.UpperLeft);
            npcDialogText.rectTransform.anchorMin = new Vector2(0.03f, 0.25f);
            npcDialogText.rectTransform.anchorMax = new Vector2(0.97f, 0.92f);
            AddAnchoredBtn(npcDialogPanel.transform, "Đóng", new Vector2(0.78f, 0.08f), new Vector2(0.97f, 0.34f), new Color(0.98f, 0.45f, 0.09f, 1f), () => npcDialogPanel.SetActive(false));
            npcDialogPanel.SetActive(false);
        }

        private void BuildBattlePanel(Transform parent)
        {
            battlePanel = CreatePanel(parent, "BattlePanel", Vector2.zero, Vector2.one, new Color(0.07f, 0.12f, 0.22f, 1f), false);

            // Rich 3-band Arena Sky, Horizon, Grassy Field & Soft Oval Shadows
            CreatePanel(battlePanel.transform, "ArenaHorizon", new Vector2(0f, 0.42f), new Vector2(0.66f, 0.50f), new Color(0.12f, 0.21f, 0.34f, 0.85f), false);
            CreatePanel(battlePanel.transform, "ArenaGround", new Vector2(0f, 0f), new Vector2(0.66f, 0.42f), new Color(0.09f, 0.20f, 0.19f, 1f), false);
            CreatePanel(battlePanel.transform, "HorizonLine", new Vector2(0f, 0.417f), new Vector2(0.66f, 0.424f), new Color(0.24f, 0.50f, 0.46f, 0.65f), false);

            var eShad = CreatePanel(battlePanel.transform, "EnemyShadow", new Vector2(0.39f, 0.34f), new Vector2(0.61f, 0.43f), Color.white, false);
            eShad.GetComponent<Image>().sprite = UITheme.OvalShadowSprite;
            var aShad = CreatePanel(battlePanel.transform, "AllyShadow", new Vector2(0.05f, 0.20f), new Vector2(0.27f, 0.29f), Color.white, false);
            aShad.GetComponent<Image>().sprite = UITheme.OvalShadowSprite;

            // Enemy HUD Card (Top-Right of Battle Stage)
            var eCard = CreatePanel(battlePanel.transform, "EnemyCard", new Vector2(0.30f, 0.79f), new Vector2(0.64f, 0.95f), new Color(0.06f, 0.09f, 0.16f, 0.92f));
            AddOutline(eCard, new Color(0.96f, 0.62f, 0.04f, 0.8f));
            enemyInfoText = CreateText(eCard.transform, "Enemy", 17, Color.white, TextAnchor.UpperLeft);
            enemyInfoText.rectTransform.anchorMin = new Vector2(0.05f, 0.46f);
            enemyInfoText.rectTransform.anchorMax = new Vector2(0.95f, 0.92f);
            var eBarBg = CreatePanel(eCard.transform, "EnemyHPBg", new Vector2(0.05f, 0.15f), new Vector2(0.95f, 0.37f), new Color(0.16f, 0.20f, 0.28f, 1f));
            var eFill = CreatePanel(eBarBg.transform, "Fill", new Vector2(0.01f, 0.1f), new Vector2(0.99f, 0.9f), new Color(0.94f, 0.27f, 0.27f, 1f), false);
            enemyHpFill = eFill.GetComponent<Image>();
            enemyHpFill.sprite = UITheme.WhiteSprite;
            enemyHpFill.type = Image.Type.Filled;
            enemyHpFill.fillMethod = Image.FillMethod.Horizontal;

            // Ally HUD Card (Bottom-Left of Battle Stage)
            var aCard = CreatePanel(battlePanel.transform, "AllyCard", new Vector2(0.03f, 0.04f), new Vector2(0.37f, 0.20f), new Color(0.06f, 0.09f, 0.16f, 0.92f));
            AddOutline(aCard, new Color(0.13f, 0.77f, 0.37f, 0.8f));
            allyInfoText = CreateText(aCard.transform, "Ally", 17, new Color(0.52f, 0.94f, 0.67f, 1f), TextAnchor.UpperLeft);
            allyInfoText.rectTransform.anchorMin = new Vector2(0.05f, 0.46f);
            allyInfoText.rectTransform.anchorMax = new Vector2(0.95f, 0.92f);
            var aBarBg = CreatePanel(aCard.transform, "AllyHPBg", new Vector2(0.05f, 0.15f), new Vector2(0.95f, 0.37f), new Color(0.16f, 0.20f, 0.28f, 1f));
            var aFill = CreatePanel(aBarBg.transform, "Fill", new Vector2(0.01f, 0.1f), new Vector2(0.99f, 0.9f), new Color(0.13f, 0.77f, 0.37f, 1f), false);
            allyHpFill = aFill.GetComponent<Image>();
            allyHpFill.sprite = UITheme.WhiteSprite;
            allyHpFill.type = Image.Type.Filled;
            allyHpFill.fillMethod = Image.FillMethod.Horizontal;

            // Ally & Enemy Sprites inside dedicated container boxes so AspectRatioFitter fits inside each box
            var allyBox = CreatePanel(battlePanel.transform, "AllyBox", new Vector2(0.04f, 0.22f), new Vector2(0.28f, 0.62f), new Color(0, 0, 0, 0));
            var allyGo = new GameObject("AllySprite");
            allyGo.transform.SetParent(allyBox.transform, false);
            var art = allyGo.AddComponent<RectTransform>();
            art.anchorMin = Vector2.zero; art.anchorMax = Vector2.one;
            art.offsetMin = Vector2.zero; art.offsetMax = Vector2.zero;
            allyBattleImg = allyGo.AddComponent<RawImage>();
            var aFit = allyGo.AddComponent<AspectRatioFitter>();
            aFit.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            aFit.aspectRatio = 1f;

            var enemyBox = CreatePanel(battlePanel.transform, "EnemyBox", new Vector2(0.38f, 0.38f), new Vector2(0.62f, 0.78f), new Color(0, 0, 0, 0));
            var enGo = new GameObject("EnemySprite");
            enGo.transform.SetParent(enemyBox.transform, false);
            var ert = enGo.AddComponent<RectTransform>();
            ert.anchorMin = Vector2.zero; ert.anchorMax = Vector2.one;
            ert.offsetMin = Vector2.zero; ert.offsetMax = Vector2.zero;
            enemyBattleImg = enGo.AddComponent<RawImage>();
            var eFit = enGo.AddComponent<AspectRatioFitter>();
            eFit.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            eFit.aspectRatio = 1f;

            var fxBox = CreatePanel(battlePanel.transform, "FxBox", new Vector2(0.36f, 0.35f), new Vector2(0.64f, 0.79f), new Color(0, 0, 0, 0));
            var fxGo = new GameObject("FxSprite");
            fxGo.transform.SetParent(fxBox.transform, false);
            var frt = fxGo.AddComponent<RectTransform>();
            frt.anchorMin = Vector2.zero; frt.anchorMax = Vector2.one;
            frt.offsetMin = Vector2.zero; frt.offsetMax = Vector2.zero;
            fxBattleImg = fxGo.AddComponent<RawImage>();
            var fxFit = fxGo.AddComponent<AspectRatioFitter>();
            fxFit.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            fxFit.aspectRatio = 1f;
            fxGo.SetActive(false);

            // Right Battle Controls (.battle-sidebar cohesive Web palette)
            var side = CreatePanel(battlePanel.transform, "BattleSide", new Vector2(0.67f, 0.04f), new Vector2(0.97f, 0.96f), new Color(0.12f, 0.16f, 0.23f, 0.96f));
            AddOutline(side, new Color(0.20f, 0.25f, 0.33f, 0.9f));
            var logBox = CreatePanel(side.transform, "Log", new Vector2(0.05f, 0.7f), new Vector2(0.95f, 0.96f), new Color(0.06f, 0.09f, 0.16f, 1f));
            AddOutline(logBox, new Color(0.20f, 0.25f, 0.33f, 0.8f));
            battleLogText = CreateText(logBox.transform, "", 16, new Color(0.97f, 0.98f, 0.99f, 1f), TextAnchor.UpperLeft);
            battleLogText.rectTransform.offsetMin = new Vector2(12, 12); battleLogText.rectTransform.offsetMax = new Vector2(-12, -12);

            battleMainGrid = CreatePanel(side.transform, "MainGrid", new Vector2(0, 0), new Vector2(1, 0.68f), new Color(0, 0, 0, 0), false);
            AddAnchoredBtn(battleMainGrid.transform, "Tấn công", new Vector2(0.05f, 0.70f), new Vector2(0.48f, 0.96f), new Color(0.98f, 0.45f, 0.09f, 1f), () => CastAttackOrSkill(null));
            AddAnchoredBtn(battleMainGrid.transform, "Kỹ năng", new Vector2(0.52f, 0.70f), new Vector2(0.95f, 0.96f), new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenBattleSubPicker("skills"));
            AddAnchoredBtn(battleMainGrid.transform, "Bắt Pet", new Vector2(0.05f, 0.38f), new Vector2(0.48f, 0.64f), new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenBattleSubPicker("capture"));
            AddAnchoredBtn(battleMainGrid.transform, "Dùng Thuốc", new Vector2(0.52f, 0.38f), new Vector2(0.95f, 0.64f), new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenBattleSubPicker("heal"));
            AddAnchoredBtn(battleMainGrid.transform, "Đổi Pet", new Vector2(0.05f, 0.06f), new Vector2(0.48f, 0.32f), new Color(0.15f, 0.20f, 0.29f, 1f), () => OpenBattleSubPicker("switch"));
            AddAnchoredBtn(battleMainGrid.transform, "Chạy trốn", new Vector2(0.52f, 0.06f), new Vector2(0.95f, 0.32f), new Color(0.28f, 0.16f, 0.14f, 1f), () => EndBattle("Đã chạy thoát."));

            battleSubPanel = CreatePanel(side.transform, "SubPicker", new Vector2(0.05f, 0.04f), new Vector2(0.95f, 0.67f), new Color(0.09f, 0.13f, 0.21f, 1f));
            AddAnchoredBtn(battleSubPanel.transform, "← Quay lại", new Vector2(0.04f, 0.82f), new Vector2(0.46f, 0.97f), new Color(0.22f, 0.28f, 0.38f, 1f), CloseBattleSubPicker);
            var subListGo = CreatePanel(battleSubPanel.transform, "SubList", new Vector2(0.03f, 0.03f), new Vector2(0.97f, 0.79f), new Color(0, 0, 0, 0), false);
            var vSub = subListGo.AddComponent<VerticalLayoutGroup>();
            vSub.spacing = 6;
            vSub.childControlHeight = true;
            vSub.childForceExpandHeight = false;
            battleSubContent = subListGo.GetComponent<RectTransform>();
            battleSubPanel.SetActive(false);
        }

        private void BuildModalPanel(Transform parent)
        {
            modalPanel = CreatePanel(parent, "ModalPanel", new Vector2(0.12f, 0.1f), new Vector2(0.88f, 0.9f), new Color(0.06f, 0.09f, 0.16f, 0.98f));
            modalTitleText = CreateText(modalPanel.transform, "Menu", 20, new Color(0.99f, 0.88f, 0.28f, 1f), TextAnchor.MiddleLeft);
            modalTitleText.rectTransform.anchorMin = new Vector2(0.03f, 0.86f);
            modalTitleText.rectTransform.anchorMax = new Vector2(0.8f, 0.98f);
            AddAnchoredBtn(modalPanel.transform, "Đóng", new Vector2(0.84f, 0.87f), new Vector2(0.97f, 0.97f), new Color(0.3f, 0.35f, 0.45f, 1f), () =>
            {
                activeModal = "";
                modalPanel.SetActive(false);
            });

            var scrollGo = CreatePanel(modalPanel.transform, "Scroll", new Vector2(0.03f, 0.04f), new Vector2(0.97f, 0.84f), new Color(0.09f, 0.13f, 0.22f, 1f));
            scrollGo.AddComponent<RectMask2D>();
            var sr = scrollGo.AddComponent<ScrollRect>();
            sr.horizontal = false;

            var content = new GameObject("Content");
            content.transform.SetParent(scrollGo.transform, false);
            modalBodyRect = content.AddComponent<RectTransform>();
            modalBodyRect.anchorMin = new Vector2(0, 1); modalBodyRect.anchorMax = new Vector2(1, 1);
            modalBodyRect.pivot = new Vector2(0.5f, 1f);
            modalBodyRect.offsetMin = Vector2.zero; modalBodyRect.offsetMax = Vector2.zero;
            var vlg = content.AddComponent<VerticalLayoutGroup>();
            vlg.padding = new RectOffset(8, 8, 8, 8);
            vlg.spacing = 6;
            vlg.childControlHeight = true;
            vlg.childForceExpandHeight = false;
            content.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            sr.content = modalBodyRect;
        }

        private GameObject CreatePanel(Transform parent, string name, Vector2 min, Vector2 max, Color col, bool rounded = true)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = min; rt.anchorMax = max;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            var img = go.AddComponent<Image>();
            if (rounded)
            {
                img.sprite = UITheme.RoundedSprite;
                img.type = Image.Type.Sliced;
            }
            img.color = col;
            return go;
        }

        private Text CreateText(Transform parent, string txt, int size, Color col, TextAnchor align)
        {
            var go = new GameObject("Text");
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            var t = go.AddComponent<Text>();
            t.font = uiFont; t.fontSize = size; t.color = col; t.alignment = align; t.text = txt;
            return t;
        }

        private void AddOutline(GameObject go, Color col)
        {
            var o = go.AddComponent<Outline>();
            o.effectColor = col;
            o.effectDistance = new Vector2(1.5f, -1.5f);
        }

        private Button CreateBtn(Transform parent, string label, Color col, Action onClick)
        {
            var go = new GameObject("Btn_" + label);
            go.transform.SetParent(parent, false);
            var img = go.AddComponent<Image>();
            img.sprite = UITheme.RoundedSprite;
            img.type = Image.Type.Sliced;
            img.color = col;
            AddOutline(go, new Color(1f, 1f, 1f, 0.2f));
            var btn = go.AddComponent<Button>();
            if (onClick != null) btn.onClick.AddListener(() => onClick());
            CreateText(go.transform, label, 15, Color.white, TextAnchor.MiddleCenter);
            return btn;
        }

        private void CreateCircleBtn(Transform parent, string label, Vector2 min, Vector2 max, Color col, Action onClick)
        {
            var box = CreatePanel(parent, "CircleBox_" + label, min, max, new Color(0, 0, 0, 0), false);
            var go = new GameObject("CircleBtn_" + label);
            go.transform.SetParent(box.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            var img = go.AddComponent<Image>();
            img.sprite = UITheme.CircleSprite;
            img.color = col;
            var fit = go.AddComponent<AspectRatioFitter>();
            fit.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            fit.aspectRatio = 1f;
            AddOutline(go, new Color(1f, 1f, 1f, 0.3f));
            var btn = go.AddComponent<Button>();
            if (onClick != null) btn.onClick.AddListener(() => onClick());
            CreateText(go.transform, label, 18, Color.white, TextAnchor.MiddleCenter);
        }

        private void AddAnchoredBtn(Transform parent, string label, Vector2 min, Vector2 max, Color col, Action onClick)
        {
            var b = CreateBtn(parent, label, col, onClick);
            var rt = b.GetComponent<RectTransform>();
            rt.anchorMin = min; rt.anchorMax = max;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
        }

        private void AddHoldDirBtn(Transform parent, string label, Vector2 min, Vector2 max, Action onStep)
        {
            var go = new GameObject("Dir_" + label);
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = min; rt.anchorMax = max;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            var img = go.AddComponent<Image>();
            img.sprite = UITheme.RoundedSprite;
            img.type = Image.Type.Sliced;
            img.color = new Color(0.08f, 0.12f, 0.20f, 0.78f);
            AddOutline(go, new Color(0.96f, 0.62f, 0.04f, 0.55f));
            var hold = go.AddComponent<TouchHoldButton>();
            hold.onStep = onStep;
            CreateText(go.transform, label, 20, Color.white, TextAnchor.MiddleCenter);
        }

        private InputField CreateInput(Transform parent, string placeholder, bool password)
        {
            var go = new GameObject("Input");
            go.transform.SetParent(parent, false);
            var img = go.AddComponent<Image>();
            img.sprite = UITheme.RoundedSprite;
            img.type = Image.Type.Sliced;
            img.color = new Color(0.12f, 0.17f, 0.27f, 1f);
            AddOutline(go, new Color(0.3f, 0.4f, 0.55f, 0.6f));
            var inp = go.AddComponent<InputField>();
            if (password) inp.contentType = InputField.ContentType.Password;
            var ph = CreateText(go.transform, placeholder, 16, new Color(0.6f, 0.67f, 0.78f, 1f), TextAnchor.MiddleLeft);
            ph.rectTransform.offsetMin = new Vector2(12, 0);
            var tx = CreateText(go.transform, "", 16, Color.white, TextAnchor.MiddleLeft);
            tx.rectTransform.offsetMin = new Vector2(12, 0);
            tx.supportRichText = false;
            inp.placeholder = ph;
            inp.textComponent = tx;
            return inp;
        }
    }
}
