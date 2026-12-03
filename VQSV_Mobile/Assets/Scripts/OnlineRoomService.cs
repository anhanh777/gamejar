using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

namespace VQSV
{
    public class RemotePlayerInfo
    {
        public string userId;
        public string username;
        public int mapId;
        public int x;
        public int y;
    }

    public class ChatMessageInfo
    {
        public string username;
        public string message;
    }

    public class OnlineRoomService : MonoBehaviour
    {
        public List<RemotePlayerInfo> RemotePlayers { get; } = new List<RemotePlayerInfo>();
        public List<ChatMessageInfo> ChatMessages { get; } = new List<ChatMessageInfo>();
        public bool OnlineTablesAvailable { get; private set; } = true;

        public IEnumerator SyncPresenceAndFetch(SupabaseService supa, int mapId, int x, int y, Action onUpdated)
        {
            if (!OnlineTablesAvailable || supa == null || !supa.IsLoggedIn) yield break;

            // Upsert own position
            var payload = new Dictionary<string, object>
            {
                { "user_id", supa.UserId },
                { "username", supa.Username ?? "Player" },
                { "map_id", mapId },
                { "x", x },
                { "y", y },
                { "updated_at", DateTime.UtcNow.ToString("o") }
            };
            byte[] body = Encoding.UTF8.GetBytes(MiniJson.Serialize(payload));
            using (var post = new UnityWebRequest($"{SupabaseService.SUPABASE_URL}/rest/v1/online_players", "POST"))
            {
                post.uploadHandler = new UploadHandlerRaw(body);
                post.downloadHandler = new DownloadHandlerBuffer();
                post.SetRequestHeader("apikey", SupabaseService.SUPABASE_KEY);
                post.SetRequestHeader("Authorization", "Bearer " + supa.AccessToken);
                post.SetRequestHeader("Content-Type", "application/json");
                post.SetRequestHeader("Prefer", "resolution=merge-duplicates,return=minimal");
                yield return post.SendWebRequest();
                if (post.responseCode == 404)
                {
                    OnlineTablesAvailable = false;
                    yield break;
                }
            }

            // Fetch players on same map
            using (var get = UnityWebRequest.Get($"{SupabaseService.SUPABASE_URL}/rest/v1/online_players?map_id=eq.{mapId}&select=user_id,username,map_id,x,y"))
            {
                get.SetRequestHeader("apikey", SupabaseService.SUPABASE_KEY);
                get.SetRequestHeader("Authorization", "Bearer " + SupabaseService.SUPABASE_KEY);
                yield return get.SendWebRequest();
                if (get.result == UnityWebRequest.Result.Success && MiniJson.Deserialize(get.downloadHandler.text) is List<object> list)
                {
                    RemotePlayers.Clear();
                    foreach (Dictionary<string, object> d in list)
                    {
                        string uid = GameDataLoader.GetStr(d, "user_id");
                        if (uid == supa.UserId) continue;
                        RemotePlayers.Add(new RemotePlayerInfo
                        {
                            userId = uid,
                            username = GameDataLoader.GetStr(d, "username", "Player"),
                            mapId = GameDataLoader.GetInt(d, "map_id"),
                            x = GameDataLoader.GetInt(d, "x"),
                            y = GameDataLoader.GetInt(d, "y"),
                        });
                    }
                }
            }

            // Fetch latest 12 chat messages
            using (var chatGet = UnityWebRequest.Get($"{SupabaseService.SUPABASE_URL}/rest/v1/online_chat?select=username,message&order=id.desc&limit=12"))
            {
                chatGet.SetRequestHeader("apikey", SupabaseService.SUPABASE_KEY);
                chatGet.SetRequestHeader("Authorization", "Bearer " + SupabaseService.SUPABASE_KEY);
                yield return chatGet.SendWebRequest();
                if (chatGet.result == UnityWebRequest.Result.Success && MiniJson.Deserialize(chatGet.downloadHandler.text) is List<object> cList)
                {
                    ChatMessages.Clear();
                    for (int i = cList.Count - 1; i >= 0; i--)
                    {
                        if (cList[i] is Dictionary<string, object> cd)
                        {
                            ChatMessages.Add(new ChatMessageInfo
                            {
                                username = GameDataLoader.GetStr(cd, "username", "Player"),
                                message = GameDataLoader.GetStr(cd, "message", ""),
                            });
                        }
                    }
                }
            }
            onUpdated?.Invoke();
        }

        public IEnumerator SendChatMessage(SupabaseService supa, string message, Action onSent)
        {
            if (!OnlineTablesAvailable || supa == null || !supa.IsLoggedIn || string.IsNullOrWhiteSpace(message)) yield break;
            var payload = new Dictionary<string, object>
            {
                { "user_id", supa.UserId },
                { "username", supa.Username ?? "Player" },
                { "message", message.Trim() }
            };
            byte[] body = Encoding.UTF8.GetBytes(MiniJson.Serialize(payload));
            using var post = new UnityWebRequest($"{SupabaseService.SUPABASE_URL}/rest/v1/online_chat", "POST");
            post.uploadHandler = new UploadHandlerRaw(body);
            post.downloadHandler = new DownloadHandlerBuffer();
            post.SetRequestHeader("apikey", SupabaseService.SUPABASE_KEY);
            post.SetRequestHeader("Authorization", "Bearer " + supa.AccessToken);
            post.SetRequestHeader("Content-Type", "application/json");
            yield return post.SendWebRequest();
            onSent?.Invoke();
        }
    }
}
