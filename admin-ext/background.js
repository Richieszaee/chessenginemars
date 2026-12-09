/* background.js — Google Classroom Tools v1.0.0
   Icon click → toggle "Admin View" di tab aktif (inject dulu kalau belum). */
'use strict';

chrome.action.onClicked.addListener((tab) => {
    if (!tab || !tab.id) return;
    const poke = () => { try { chrome.tabs.sendMessage(tab.id, { type: '__gct_toggle' }).catch(() => {}); } catch (e) {} };
    try {
        chrome.tabs.sendMessage(tab.id, { type: '__gct_toggle' }).catch(() => {
            chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
                .then(() => setTimeout(poke, 150)).catch(() => {});
        });
    } catch (e) {}
});

chrome.runtime.onInstalled.addListener(() => {
    try { chrome.tabs.create({ url: 'https://classroom.google.com' }); } catch (e) {}
});
