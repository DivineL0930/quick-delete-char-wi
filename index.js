(function () {
    const EXT_ID = 'quick-delete-char-wi';
    const PANEL_ID = 'quick_delete_char_wi_panel';
    const CHAR_BAR_BTN_ID = 'quick_delete_char_wi_btn';
    const BULK_BTN_ID = 'qd_bulk_delete_wi_btn';
    const MODAL_ID = 'quick_delete_char_wi_modal';
    const STYLE_ID = 'quick_delete_char_wi_style';
    const STORAGE_KEY_CARD_BTN = 'qd_char_wi_show_card_btn';

    console.log(`[${EXT_ID}] 插件脚本已加载 (v1.1)`);

    let cachedModules = null;
    let refreshTimer = null;

    function isCardBtnEnabled() {
        const val = localStorage.getItem(STORAGE_KEY_CARD_BTN);
        return val === null ? true : val === '1';
    }

    function setCardBtnEnabled(enabled) {
        localStorage.setItem(STORAGE_KEY_CARD_BTN, enabled ? '1' : '0');
        document.body.classList.toggle('qd-hide-card-btns', !enabled);
        if (enabled) scheduleRefresh();
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    async function loadSTModules() {
        if (cachedModules) return cachedModules;
        const tryImport = async (paths) => {
            for (const p of paths) {
                try {
                    return await import(p);
                } catch {
                    // 尝试下一个路径
                }
            }
            return {};
        };
        const [scriptMod, wiMod, bulkMod] = await Promise.all([
            tryImport(['/script.js', '../../../../script.js']),
            tryImport(['/scripts/world-info.js', '../../../world-info.js']),
            tryImport(['/scripts/BulkEditOverlay.js', '../../../BulkEditOverlay.js']),
        ]);
        cachedModules = { scriptMod, wiMod, bulkMod };
        return cachedModules;
    }

    function isElementVisible(el) {
        if (!el || !el.isConnected) return false;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
            return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            #rm_print_characters_block .character_select {
                position: relative !important;
            }
            .qd-card-del-btn {
                position: absolute !important;
                right: 6px !important;
                bottom: 6px !important;
                z-index: 20 !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 2px !important;
                padding: 4px 7px !important;
                margin: 0 !important;
                min-width: unset !important;
                width: auto !important;
                height: auto !important;
                border-radius: 5px !important;
                background: rgba(24, 16, 16, 0.88) !important;
                border: 1px solid rgba(255, 138, 128, 0.55) !important;
                color: #ff8a80 !important;
                font-size: 12px !important;
                line-height: 1 !important;
                cursor: pointer !important;
                opacity: 0.72 !important;
                box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45) !important;
                transition: opacity 0.16s ease, background 0.16s ease, transform 0.14s ease !important;
            }
            #rm_print_characters_block .character_select:hover .qd-card-del-btn {
                opacity: 1 !important;
            }
            .qd-card-del-btn:hover {
                opacity: 1 !important;
                background: #a8322d !important;
                border-color: #ffb4ad !important;
                color: #ffffff !important;
                transform: scale(1.07);
            }
            body.qd-bulk-active .qd-card-del-btn,
            body.qd-hide-card-btns .qd-card-del-btn {
                display: none !important;
            }
            #${BULK_BTN_ID} {
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 1px !important;
                color: #ff8a80 !important;
                cursor: pointer !important;
                padding: 0 5px !important;
                border-radius: 4px !important;
                transition: background 0.15s ease, color 0.15s ease !important;
            }
            #${BULK_BTN_ID}:hover {
                background: rgba(168, 50, 45, 0.45) !important;
                color: #ffffff !important;
            }
        `;
        document.head.appendChild(style);
        document.body.classList.toggle('qd-hide-card-btns', !isCardBtnEnabled());
    }

    /** 从单个角色卡片 DOM 反查角色对象（兼容 chid / CharID / avatar / 头像路径） */
    function getCharFromCard(card, chars) {
        if (!card || !Array.isArray(chars)) return null;

        const chidAttr = card.getAttribute('chid') ?? card.dataset?.chid;
        if (chidAttr !== null && chidAttr !== undefined && chidAttr !== '') {
            const c = chars[Number(chidAttr)];
            if (c) return c;
        }

        if (card.id) {
            const m = card.id.match(/^CharID(\d+)$/i);
            if (m && chars[Number(m[1])]) return chars[Number(m[1])];
        }

        const avAttr = card.getAttribute('avatar') || card.dataset?.avatar;
        if (avAttr) {
            const c = chars.find(x => x.avatar === avAttr);
            if (c) return c;
        }

        const img = card.querySelector('img');
        if (img && img.src) {
            try {
                const decoded = decodeURIComponent(img.src);
                const c = chars.find(x => x.avatar && decoded.includes(x.avatar));
                if (c) return c;
            } catch {
                // ignore
            }
        }
        return null;
    }

    /** 获取当前打开/聊天的单个角色 */
    function getCurrentCharacter(context) {
        const chars = context.characters || [];
        const avatarInput = document.querySelector('#avatar_url_pole')?.value?.trim();
        if (avatarInput) {
            const byAvatar = chars.find(c => c.avatar === avatarInput);
            if (byAvatar) return byAvatar;
        }
        if (context.characterId !== undefined && chars[context.characterId]) {
            return chars[context.characterId];
        }
        return null;
    }

    /** 查找右侧角色栏中批量编辑的原生「删除垃圾桶」按钮（结构定位，不依赖固定ID） */
    function findBulkDeleteAnchor() {
        const root = document.getElementById('right-nav-panel') || document;

        // 1. 优先匹配常见固定 ID/类名
        const direct = root.querySelector('#bulk_delete_button, #bulk_del_button, #bulk_edit_delete, .bulk_delete_button');
        if (direct) return direct;

        // 2. 通过「全选双勾 fa-check-double」同排定位旁边的「垃圾桶 fa-trash」
        const checkDoubleIcons = root.querySelectorAll('.fa-check-double');
        for (const icon of checkDoubleIcons) {
            // 排除自己或其他无关区域，只在角色列表面板内找
            if (icon.closest('#extensions_settings, #extensions_settings2')) continue;

            let container = icon.parentElement;
            for (let depth = 0; depth < 4 && container && container !== root; depth++) {
                const trashIcon = container.querySelector(
                    '.fa-trash:not(.qd-icon), .fa-trash-can:not(.qd-icon), .fa-trash-alt:not(.qd-icon)'
                );
                if (trashIcon && !trashIcon.closest(`#${BULK_BTN_ID}`)) {
                    const clickable = trashIcon.closest('button, .menu_button, .fa-solid, .fa-regular, [title], [id]') || trashIcon;
                    // 若 clickable 就是外层容器本身，则退回垃圾桶元素本身
                    return clickable === container ? trashIcon : clickable;
                }
                container = container.parentElement;
            }
        }
        return null;
    }

    /** 判断批量编辑模式当前是否开启 */
    function isBulkModeActive() {
        const anchor = findBulkDeleteAnchor();
        return isElementVisible(anchor);
    }

    function syncBulkModeState() {
        const active = isBulkModeActive();
        document.body.classList.toggle('qd-bulk-active', active);

        const bulkBtn = document.getElementById(BULK_BTN_ID);
        const anchor = findBulkDeleteAnchor();
        if (bulkBtn && anchor) {
            const hidden = !isElementVisible(anchor);
            bulkBtn.style.setProperty('display', hidden ? 'none' : 'inline-flex', 'important');
        }
    }

    /** 获取批量编辑模式下所有选中的角色 */
    function getBulkSelectedCharacters(context, bulkMod) {
        const chars = context.characters || [];
        const found = new Map();

        // 1. 从 DOM 角色卡片上识别各种选中态
        const cards = document.querySelectorAll('#rm_print_characters_block .character_select');
        for (const card of cards) {
            const char = getCharFromCard(card, chars);
            if (!char) continue;

            const classStr = typeof card.className === 'string' ? card.className : '';
            const hasSelectedClass = /\b[\w-]*selected[\w-]*\b/i.test(classStr);
            const hasCheckedBox = Boolean(
                card.querySelector('input[type="checkbox"]:checked') ||
                card.querySelector('.fa-square-check, .fa-check-square, .fa-circle-check')
            );
            const hasAriaOrData =
                card.getAttribute('aria-selected') === 'true' ||
                card.dataset?.selected === 'true';

            if (hasSelectedClass || hasCheckedBox || hasAriaOrData) {
                found.set(char.avatar, char);
            }
        }

        // 2. 兜底读取 BulkEditOverlay 模块里的选中集合（兼容只存在内存中的情况）
        if (found.size === 0 && bulkMod) {
            const candidates = [
                bulkMod.BulkEditOverlay?.selectedCharacters,
                bulkMod.BulkEditOverlay?.instance?.selectedCharacters,
                bulkMod.BulkEditOverlay?.instance?.characterIds,
                bulkMod.selectedCharacters,
            ];
            for (const list of candidates) {
                if (list && typeof list[Symbol.iterator] === 'function') {
                    for (const item of list) {
                        const char = (typeof item === 'number' || /^\d+$/.test(String(item)))
                            ? chars[Number(item)]
                            : chars.find(c => c.avatar === item);
                        if (char) found.set(char.avatar, char);
                    }
                }
            }
        }

        return Array.from(found.values());
    }

    /** 汇总目标角色绑定的所有世界书，并检测其他未选中角色和全局启用状态 */
    function collectBoundWorldBooks(targetChars, context, wiMod) {
        const charLoreList = wiMod.world_info?.charLore || [];
        const existingBooks = new Set(wiMod.world_names || []);
        const globalBooks = new Set(wiMod.selected_world_info || []);

        const targetAvatarSet = new Set(targetChars.map(c => c.avatar));
        const targetBaseSet = new Set(targetChars.map(c => c.avatar.replace(/\.[^/.]+$/, '')));

        const bookMap = new Map();

        const addBook = (bookName, type, ownerName, isGuessed = false) => {
            if (!bookName || typeof bookName !== 'string') return;
            const trimmed = bookName.trim();
            if (!trimmed) return;

            if (!bookMap.has(trimmed)) {
                bookMap.set(trimmed, {
                    name: trimmed,
                    type,
                    isGuessed,
                    exists: existingBooks.size === 0 ? true : existingBooks.has(trimmed),
                    boundBy: [],
                    usedByOthers: [],
                    isGlobal: globalBooks.has(trimmed),
                });
            }
            const entry = bookMap.get(trimmed);
            if (!isGuessed && entry.isGuessed) {
                entry.isGuessed = false;
                entry.type = type;
            }
            if (ownerName && !entry.boundBy.includes(ownerName)) {
                entry.boundBy.push(ownerName);
            }
        };

        for (const char of targetChars) {
            const avatarBase = char.avatar.replace(/\.[^/.]+$/, '');
            const displayName = char.name || char.avatar;

            addBook(char?.data?.extensions?.world, '主世界书', displayName, false);

            const myLoreEntry = charLoreList.find(
                e => e?.name === avatarBase || e?.name === char.avatar
            );
            if (Array.isArray(myLoreEntry?.extraBooks)) {
                for (const b of myLoreEntry.extraBooks) {
                    addBook(b, '附加世界书', displayName, false);
                }
            }

            const embeddedName = char?.data?.character_book?.name;
            if (embeddedName && existingBooks.has(embeddedName) && !bookMap.has(embeddedName)) {
                addBook(embeddedName, '同名世界书', displayName, true);
            }
        }

        const allChars = context.characters || [];
        for (const other of allChars) {
            if (!other || targetAvatarSet.has(other.avatar)) continue;
            const otherPrimary = other?.data?.extensions?.world;
            if (otherPrimary && bookMap.has(otherPrimary)) {
                const name = other.name || other.avatar;
                if (!bookMap.get(otherPrimary).usedByOthers.includes(name)) {
                    bookMap.get(otherPrimary).usedByOthers.push(name);
                }
            }
        }
        for (const entry of charLoreList) {
            if (!entry || targetBaseSet.has(entry.name) || targetAvatarSet.has(entry.name)) continue;
            if (!Array.isArray(entry.extraBooks)) continue;
            for (const b of entry.extraBooks) {
                if (bookMap.has(b) && !bookMap.get(b).usedByOthers.includes(entry.name)) {
                    bookMap.get(b).usedByOthers.push(entry.name);
                }
            }
        }

        return Array.from(bookMap.values());
    }

    async function deleteSingleWorldBook(bookName, context, wiMod) {
        const res = await fetch('/api/worldinfo/delete', {
            method: 'POST',
            headers: context.getRequestHeaders(),
            body: JSON.stringify({ name: bookName }),
        });
        if (!res.ok) {
            throw new Error(`删除世界书「${bookName}」失败 (HTTP ${res.status})`);
        }
        if (Array.isArray(wiMod.selected_world_info)) {
            const idx = wiMod.selected_world_info.indexOf(bookName);
            if (idx !== -1) wiMod.selected_world_info.splice(idx, 1);
        }
    }

    function cleanupCharLore(targetChars, deletedBooks, context, wiMod) {
        const charLoreList = wiMod.world_info?.charLore;
        if (!Array.isArray(charLoreList)) return;

        const targetAvatarSet = new Set(targetChars.map(c => c.avatar));
        const targetBaseSet = new Set(targetChars.map(c => c.avatar.replace(/\.[^/.]+$/, '')));
        const deletedSet = new Set(deletedBooks);
        let changed = false;

        for (let i = charLoreList.length - 1; i >= 0; i--) {
            const item = charLoreList[i];
            if (!item) continue;
            if (targetBaseSet.has(item.name) || targetAvatarSet.has(item.name)) {
                charLoreList.splice(i, 1);
                changed = true;
            } else if (Array.isArray(item.extraBooks)) {
                const before = item.extraBooks.length;
                item.extraBooks = item.extraBooks.filter(b => !deletedSet.has(b));
                if (item.extraBooks.length !== before) changed = true;
            }
        }

        if (changed && typeof context.saveSettingsDebounced === 'function') {
            context.saveSettingsDebounced();
        }
    }

    function showConfirmModal(targetChars, books) {
        return new Promise((resolve) => {
            document.getElementById(MODAL_ID)?.remove();

            const isBatch = targetChars.length > 1;
            const charTagsHtml = targetChars.map(c => `
                <span style="display:inline-block;padding:2px 8px;margin:2px 4px 2px 0;border-radius:4px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.14);font-size:0.86em;">
                    ${escapeHtml(c.name || c.avatar)}
                </span>
            `).join('');

            const booksHtml = books.length === 0
                ? `<div style="opacity:0.7;font-size:0.9em;padding:8px 0;">未检测到绑定世界书（将仅删除角色）。</div>`
                : books.map((b, i) => {
                    const hasRisk = b.usedByOthers.length > 0 || b.isGlobal || b.isGuessed;
                    const checked = b.exists && !hasRisk ? 'checked' : '';
                    const disabled = b.exists ? '' : 'disabled';

                    const warnParts = [];
                    if (!b.exists) warnParts.push('文件已不存在');
                    if (b.isGuessed) warnParts.push('未显式绑定，仅与卡内书名相同，请核对');
                    if (b.isGlobal) warnParts.push('当前全局已启用');
                    if (b.usedByOthers.length > 0) warnParts.push(`仍有未选中角色在用: ${b.usedByOthers.join('、')}`);

                    const warnHtml = warnParts.length > 0
                        ? `<div style="color:#ff8a80;font-size:0.8em;margin-top:3px;">⚠ ${escapeHtml(warnParts.join('；'))}</div>`
                        : '';
                    const ownerHtml = isBatch && b.boundBy.length > 0
                        ? `<div style="opacity:0.65;font-size:0.78em;margin-top:2px;">归属：${escapeHtml(b.boundBy.join('、'))}</div>`
                        : '';

                    return `
                        <label style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;margin:6px 0;border-radius:6px;background:rgba(255,255,255,0.04);border:1px solid ${hasRisk ? 'rgba(255,138,128,0.45)' : 'rgba(255,255,255,0.12)'};cursor:${b.exists ? 'pointer' : 'not-allowed'};">
                            <input type="checkbox" class="qd-wi-cb" data-idx="${i}" ${checked} ${disabled} style="margin-top:3px;">
                            <div style="flex:1;min-width:0;word-break:break-all;">
                                <div>
                                    <span style="font-size:0.76em;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,0.1);margin-right:6px;">${escapeHtml(b.type)}</span>
                                    <strong>${escapeHtml(b.name)}</strong>
                                </div>
                                ${ownerHtml}
                                ${warnHtml}
                            </div>
                        </label>
                    `;
                }).join('');

            const overlay = document.createElement('div');
            overlay.id = MODAL_ID;
            overlay.style.cssText = `
                position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.7);
                backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;
            `;
            overlay.innerHTML = `
                <div style="width:100%;max-width:490px;background:var(--SmartThemeBlurTintColor,#1b1d1b);color:var(--SmartThemeBodyColor,#e8e4d8);border:1px solid var(--SmartThemeBorderColor,#4a4638);border-radius:10px;padding:18px 20px;box-shadow:0 14px 36px rgba(0,0,0,0.55);">
                    <div style="font-size:1.08em;font-weight:bold;margin-bottom:10px;color:#ff8a80;">
                        <i class="fa-solid fa-triangle-exclamation"></i>
                        ${isBatch ? `批量删除 ${targetChars.length} 个角色及绑定世界书` : '确认删除角色及绑定世界书'}
                    </div>
                    <div style="max-height:96px;overflow-y:auto;margin-bottom:10px;line-height:1.5;">
                        ${charTagsHtml}
                    </div>
                    <label style="display:flex;align-items:center;gap:8px;padding:8px 10px;margin-bottom:10px;border-radius:6px;background:rgba(255,255,255,0.04);cursor:pointer;">
                        <input type="checkbox" id="qd_delete_chats" checked>
                        <span>同时删除${isBatch ? '这些角色' : '该角色'}的所有聊天记录</span>
                    </label>
                    <div style="font-size:0.85em;opacity:0.85;margin-bottom:4px;">勾选要一并删除的世界书（被其他角色共用或全局启用的默认不勾选）：</div>
                    <div style="max-height:220px;overflow-y:auto;">${booksHtml}</div>
                    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px;">
                        <button type="button" id="qd_cancel" class="menu_button" style="width:auto;padding:6px 16px;">取消</button>
                        <button type="button" id="qd_confirm" class="menu_button redWarningBG" style="width:auto;padding:6px 16px;background:#a8322d;color:#fff;">确认删除</button>
                    </div>
                </div>
            `;

            const close = (result) => {
                overlay.remove();
                resolve(result);
            };

            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) close(null);
            });
            overlay.querySelector('#qd_cancel').addEventListener('click', () => close(null));
            overlay.querySelector('#qd_confirm').addEventListener('click', () => {
                const deleteChats = overlay.querySelector('#qd_delete_chats').checked;
                const selectedBooks = [];
                overlay.querySelectorAll('.qd-wi-cb:checked').forEach(cb => {
                    const idx = Number(cb.dataset.idx);
                    if (books[idx]) selectedBooks.push(books[idx].name);
                });
                close({ deleteChats, selectedBooks });
            });

            document.body.appendChild(overlay);
        });
    }

    async function runQuickDeleteForChars(targetChars, fromBulkMode = false) {
        const context = window.SillyTavern?.getContext?.();
        if (!context) {
            alert('无法获取 SillyTavern 上下文。');
            return;
        }
        if (!targetChars || targetChars.length === 0) {
            window.toastr?.warning?.(fromBulkMode ? '请先在批量编辑中点选至少一个角色。' : '未找到可删除的角色。');
            return;
        }

        const { scriptMod, wiMod } = await loadSTModules();
        const boundBooks = collectBoundWorldBooks(targetChars, context, wiMod);
        const choice = await showConfirmModal(targetChars, boundBooks);
        if (!choice) return;

        const deletedBooks = [];
        const failedBooks = [];

        for (const bookName of choice.selectedBooks) {
            try {
                await deleteSingleWorldBook(bookName, context, wiMod);
                deletedBooks.push(bookName);
            } catch (err) {
                console.error(`[${EXT_ID}]`, err);
                failedBooks.push(bookName);
            }
        }

        cleanupCharLore(targetChars, deletedBooks, context, wiMod);
        if (deletedBooks.length > 0 && typeof wiMod.updateWorldInfoList === 'function') {
            try {
                await wiMod.updateWorldInfoList();
            } catch (err) {
                console.warn(`[${EXT_ID}] 刷新世界书列表失败:`, err);
            }
        }

        const activeChar = context.characters?.[context.characterId];
        let activeCharToDelete = null;
        const deletedChars = [];
        const failedChars = [];

        for (const char of targetChars) {
            if (activeChar && char.avatar === activeChar.avatar && typeof scriptMod.deleteCharacter === 'function') {
                activeCharToDelete = char;
                continue;
            }
            try {
                const res = await fetch('/api/characters/delete', {
                    method: 'POST',
                    headers: context.getRequestHeaders(),
                    body: JSON.stringify({
                        avatar_url: char.avatar,
                        delete_chats: choice.deleteChats,
                    }),
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                deletedChars.push(char.name || char.avatar);
                try { localStorage.removeItem(`AlertWI_${char.name}`); } catch { /* ignore */ }
            } catch (err) {
                console.error(`[${EXT_ID}] 删除角色 ${char.name} 失败:`, err);
                failedChars.push(char.name || char.avatar);
            }
        }

        if (activeCharToDelete) {
            try {
                await scriptMod.deleteCharacter(activeCharToDelete.avatar, { deleteChats: choice.deleteChats });
                deletedChars.push(activeCharToDelete.name || activeCharToDelete.avatar);
                try { localStorage.removeItem(`AlertWI_${activeCharToDelete.name}`); } catch { /* ignore */ }
            } catch (err) {
                console.error(`[${EXT_ID}] 删除当前角色失败:`, err);
                failedChars.push(activeCharToDelete.name || activeCharToDelete.avatar);
            }
        } else if (deletedChars.length > 0) {
            try {
                await context.getCharacters?.();
            } catch (err) {
                console.warn(`[${EXT_ID}] 刷新角色列表失败:`, err);
            }
        }

        if (deletedChars.length > 0) {
            const charSummary = deletedChars.length === 1
                ? `「${deletedChars[0]}」`
                : `${deletedChars.length} 个角色`;
            const bookSummary = deletedBooks.length > 0
                ? `，以及 ${deletedBooks.length} 本世界书（${deletedBooks.join('、')}）`
                : '';
            window.toastr?.success?.(`已删除${charSummary}${bookSummary}`);
        }
        if (failedChars.length > 0) {
            window.toastr?.error?.(`以下角色删除失败：${failedChars.join('、')}`);
        }
        if (failedBooks.length > 0) {
            window.toastr?.error?.(`以下世界书删除失败：${failedBooks.join('、')}`);
        }

        scheduleRefresh();
    }

    /** 入口 1：在批量编辑工具栏「垃圾桶」旁注入红色「删角色+世界书」按钮 */
    function injectBulkToolbarButton() {
        const anchor = findBulkDeleteAnchor();
        if (!anchor) {
            syncBulkModeState();
            return;
        }

        if (!document.getElementById(BULK_BTN_ID)) {
            const btn = document.createElement('div');
            btn.id = BULK_BTN_ID;
            btn.className = 'menu_button menu_button_icon';
            btn.title = '批量删除选中角色 + 对应世界书';
            btn.innerHTML = `
                <i class="fa-solid fa-trash-can qd-icon"></i>
                <i class="fa-solid fa-book qd-icon" style="font-size:0.72em;margin-left:-2px;align-self:flex-end;"></i>
            `;
            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                const context = window.SillyTavern?.getContext?.();
                if (!context) return;
                const { bulkMod } = await loadSTModules();
                const selected = getBulkSelectedCharacters(context, bulkMod);
                await runQuickDeleteForChars(selected, true);
            });

            anchor.insertAdjacentElement('afterend', btn);
        }

        syncBulkModeState();
    }

    /** 入口 2：在角色列表每张卡片右下角注入快捷删除角标 */
    function injectCardButtons() {
        if (!isCardBtnEnabled()) return;
        const container = document.getElementById('rm_print_characters_block');
        if (!container) return;

        const cards = container.querySelectorAll('.character_select');
        for (const card of cards) {
            if (card.querySelector('.qd-card-del-btn')) continue;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'qd-card-del-btn';
            btn.title = '快捷删除此角色 + 对应世界书';
            btn.innerHTML = `<i class="fa-solid fa-trash-can qd-icon"></i><i class="fa-solid fa-book qd-icon" style="font-size:0.78em;"></i>`;

            const blockBubble = (e) => {
                e.stopPropagation();
            };
            btn.addEventListener('mousedown', blockBubble);
            btn.addEventListener('pointerdown', blockBubble);
            btn.addEventListener('touchstart', blockBubble, { passive: true });
            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                const context = window.SillyTavern?.getContext?.();
                const char = getCharFromCard(card, context?.characters);
                if (!char) {
                    console.warn(`[${EXT_ID}] 无法识别卡片角色:`, card);
                    window.toastr?.warning?.('未能识别该角色信息，请按 F12 查看控制台。');
                    return;
                }
                await runQuickDeleteForChars([char], false);
            });

            card.appendChild(btn);
        }
    }

    /** 入口 3：在角色编辑页原删除按钮旁注入快捷按钮 */
    function injectCharBarButton() {
        if (document.getElementById(CHAR_BAR_BTN_ID)) return;
        const anchor = document.getElementById('delete_button') || document.getElementById('export_button');
        if (!anchor) return;

        const btn = document.createElement('div');
        btn.id = CHAR_BAR_BTN_ID;
        btn.className = 'menu_button menu_button_icon';
        btn.title = '快捷删除角色 + 对应世界书';
        btn.style.cssText = 'color:#ff8a80;position:relative;';
        btn.innerHTML = `
            <i class="fa-solid fa-trash-can qd-icon"></i>
            <i class="fa-solid fa-book qd-icon" style="font-size:0.65em;margin-left:-3px;align-self:flex-end;"></i>
        `;
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const context = window.SillyTavern?.getContext?.();
            const char = context ? getCurrentCharacter(context) : null;
            await runQuickDeleteForChars(char ? [char] : [], false);
        });

        anchor.insertAdjacentElement('afterend', btn);

        const syncDisplay = () => {
            btn.style.display = anchor.style.display || getComputedStyle(anchor).display;
        };
        syncDisplay();
        new MutationObserver(syncDisplay).observe(anchor, { attributes: true, attributeFilter: ['style', 'class'] });
    }

    /** 入口 4：扩展程序抽屉面板 */
    function injectExtensionPanel() {
        const container = document.getElementById('extensions_settings')
            || document.getElementById('extensions_settings2');
        if (!container || document.getElementById(PANEL_ID)) return;

        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.className = 'inline-drawer';
        panel.innerHTML = `
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>快捷删除角色与世界书</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label class="checkbox_label" style="margin:6px 0 10px 0;cursor:pointer;">
                    <input type="checkbox" id="qd_toggle_card_btn" ${isCardBtnEnabled() ? 'checked' : ''}>
                    <span>在角色列表卡片右下角显示快捷删除角标</span>
                </label>
                <div style="font-size:0.84em;opacity:0.8;margin-bottom:10px;line-height:1.5;">
                    批量编辑模式下也会在右侧垃圾桶旁自动显示红色「删角色+世界书」图标。
                </div>
                <div id="qd_panel_run_btn" class="menu_button" style="background:#a8322d;color:#fff;width:100%;justify-content:center;gap:6px;">
                    <i class="fa-solid fa-trash-can qd-icon"></i>
                    <span>删除当前角色 + 对应世界书</span>
                </div>
            </div>
        `;
        panel.querySelector('#qd_toggle_card_btn').addEventListener('change', (e) => {
            setCardBtnEnabled(e.target.checked);
        });
        panel.querySelector('#qd_panel_run_btn').addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const context = window.SillyTavern?.getContext?.();
            const char = context ? getCurrentCharacter(context) : null;
            await runQuickDeleteForChars(char ? [char] : [], false);
        });

        container.prepend(panel);
    }

    function runAll() {
        injectExtensionPanel();
        injectCharBarButton();
        injectBulkToolbarButton();
        injectCardButtons();
    }

    function scheduleRefresh() {
        if (refreshTimer) clearTimeout(refreshTimer);
        refreshTimer = setTimeout(runAll, 90);
    }

    /** 持续监听右侧角色面板（包含分页子容器与批量编辑工具栏的显隐） */
    function setupObservers() {
        const rightNav = document.getElementById('right-nav-panel');
        if (rightNav && !rightNav.dataset.qdObserved) {
            rightNav.dataset.qdObserved = '1';
            new MutationObserver((mutations) => {
                // 忽略自己注入的按钮引起的 DOM 变动，避免死循环
                const relevant = mutations.some(m => {
                    const t = m.target;
                    if (t && (t.id === BULK_BTN_ID || t.classList?.contains?.('qd-card-del-btn'))) {
                        return false;
                    }
                    return true;
                });
                if (relevant) scheduleRefresh();
            }).observe(rightNav, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['style', 'class', 'hidden'],
            });
        }
    }

    function init() {
        injectStyles();
        runAll();
        setupObservers();

        document.addEventListener('click', (e) => {
            if (e.target.closest('#right-nav-panel, #rightNavDrawerIcon, #rm_button_characters')) {
                setTimeout(runAll, 120);
            }
        });

        // 兜底检查，确保异步渲染完成
        const timer = setInterval(() => {
            setupObservers();
            runAll();
        }, 1500);
        setTimeout(() => clearInterval(timer), 15000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();