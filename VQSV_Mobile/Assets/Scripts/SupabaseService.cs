using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

namespace VQSV
{
    public class SupabaseService : MonoBehaviour
    {
        public const string SUPABASE_URL = "https://dpervjtuzoayaszgxnsy.supabase.co";
        public const string SUPABASE_KEY = "sb_publishable_g74dIEflAxN6-xyRRPmZUA_Q_mwhRWs";

        public string AccessToken { get; private set; }
        public string UserId { get; private set; }
        public string Username { get; private set; }
        public bool IsLoggedIn => !string.IsNullOrEmpty(AccessToken) && !string.IsNullOrEmpty(UserId);

        public IEnumerator SignUp(string username, string password, Action<bool, string> callback)
        {
            string email = ToAuthEmail(username);
            var payload = new Dictionary<string, object>
            {
                { "email", email },
                { "password", password },
                { "data", new Dictionary<string, object> { { "username", username } } }
            };
            yield return AuthRequest("/auth/v1/signup", payload, username, callback);
        }

        public IEnumerator SignIn(string username, string password, Action<bool, string> callback)
        {
            string email = ToAuthEmail(username);
            var payload = new Dictionary<string, object>
            {
                { "email", email },
                { "password", password }
            };
            yield return AuthRequest("/auth/v1/token?grant_type=password", payload, username, callback);
        }

        private string ToAuthEmail(string username)
        {
            string clean = username.Trim().ToLowerInvariant();
            if (clean.Contains("@")) return clean;
            return $"{clean}@vqsv.local";
        }

        private IEnumerator AuthRequest(string path, Dictionary<string, object> payload, string username, Action<bool, string> callback)
        {
            byte[] body = Encoding.UTF8.GetBytes(MiniJson.Serialize(payload));
            using var req = new UnityWebRequest(SUPABASE_URL + path, "POST");
            req.uploadHandler = new UploadHandlerRaw(body);
            req.downloadHandler = new DownloadHandlerBuffer();
            req.SetRequestHeader("apikey", SUPABASE_KEY);
            req.SetRequestHeader("Content-Type", "application/json");
            yield return req.SendWebRequest();

            if (req.result != UnityWebRequest.Result.Success)
            {
                callback?.Invoke(false, $"Lỗi đăng nhập ({req.responseCode}): {req.downloadHandler.text}");
                yield break;
            }

            var obj = MiniJson.Deserialize(req.downloadHandler.text) as Dictionary<string, object>;
            if (obj != null && obj.TryGetValue("access_token", out object tok))
            {
                AccessToken = tok?.ToString();
                if (obj.TryGetValue("user", out object uObj) && uObj is Dictionary<string, object> userDict)
                {
                    UserId = userDict.TryGetValue("id", out object idVal) ? idVal?.ToString() : "";
                }
                Username = username;
                callback?.Invoke(true, "Đăng nhập thành công!");
            }
            else
            {
                callback?.Invoke(false, "Tài khoản chưa kích hoạt hoặc sai thông tin.");
            }
        }

        public IEnumerator FetchModsFromCloud(Action<Dictionary<string, object>, string> callback)
        {
            using var req = UnityWebRequest.Get($"{SUPABASE_URL}/rest/v1/game_mods?id=eq.vqsv_main&select=data");
            req.SetRequestHeader("apikey", SUPABASE_KEY);
            req.SetRequestHeader("Authorization", "Bearer " + SUPABASE_KEY);
            yield return req.SendWebRequest();

            if (req.result != UnityWebRequest.Result.Success)
            {
                callback?.Invoke(null, req.error);
                yield break;
            }

            if (MiniJson.Deserialize(req.downloadHandler.text) is List<object> rows && rows.Count > 0)
            {
                if (rows[0] is Dictionary<string, object> row && row.TryGetValue("data", out object dataObj) && dataObj is Dictionary<string, object> modsDict)
                {
                    callback?.Invoke(modsDict, null);
                    yield break;
                }
            }
            callback?.Invoke(null, "Chưa có dữ liệu mod trên Cloud.");
        }

        public IEnumerator LoadPlayerSave(Action<Dictionary<string, object>> callback)
        {
            if (!IsLoggedIn)
            {
                callback?.Invoke(null);
                yield break;
            }
            using var req = UnityWebRequest.Get($"{SUPABASE_URL}/rest/v1/player_saves?user_id=eq.{UserId}&select=save_data");
            req.SetRequestHeader("apikey", SUPABASE_KEY);
            req.SetRequestHeader("Authorization", "Bearer " + AccessToken);
            yield return req.SendWebRequest();

            if (req.result == UnityWebRequest.Result.Success &&
                MiniJson.Deserialize(req.downloadHandler.text) is List<object> rows &&
                rows.Count > 0 &&
                rows[0] is Dictionary<string, object> row &&
                row.TryGetValue("save_data", out object saveObj) &&
                saveObj is Dictionary<string, object> saveDict)
            {
                callback?.Invoke(saveDict);
                yield break;
            }
            callback?.Invoke(null);
        }

        public IEnumerator SavePlayerProgress(Dictionary<string, object> saveData, Action<bool> callback = null)
        {
            if (!IsLoggedIn)
            {
                callback?.Invoke(false);
                yield break;
            }
            var payload = new Dictionary<string, object>
            {
                { "user_id", UserId },
                { "username", Username ?? "Player" },
                { "save_data", saveData },
                { "updated_at", DateTime.UtcNow.ToString("o") }
            };
            byte[] body = Encoding.UTF8.GetBytes(MiniJson.Serialize(payload));
            using var req = new UnityWebRequest($"{SUPABASE_URL}/rest/v1/player_saves", "POST");
            req.uploadHandler = new UploadHandlerRaw(body);
            req.downloadHandler = new DownloadHandlerBuffer();
            req.SetRequestHeader("apikey", SUPABASE_KEY);
            req.SetRequestHeader("Authorization", "Bearer " + AccessToken);
            req.SetRequestHeader("Content-Type", "application/json");
            req.SetRequestHeader("Prefer", "resolution=merge-duplicates,return=minimal");
            yield return req.SendWebRequest();
            callback?.Invoke(req.result == UnityWebRequest.Result.Success);
        }
    }
}
