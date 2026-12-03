using System;
using UnityEngine;
using UnityEngine.EventSystems;

namespace VQSV
{
    public class TouchHoldButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler
    {
        public Action onStep;
        public float repeatInterval = 0.14f;
        private bool held;
        private float timer;

        public void OnPointerDown(PointerEventData eventData)
        {
            held = true;
            timer = repeatInterval;
            onStep?.Invoke();
        }

        public void OnPointerUp(PointerEventData eventData) => held = false;
        public void OnPointerExit(PointerEventData eventData) => held = false;

        private void Update()
        {
            if (!held) return;
            timer -= Time.deltaTime;
            if (timer <= 0f)
            {
                timer = repeatInterval;
                onStep?.Invoke();
            }
        }
    }
}
