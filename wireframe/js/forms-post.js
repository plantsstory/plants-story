/* ============================================================
   投稿の部分 (moved out of forms.js on 12-08, 改善提案 4): the contribute form, the inline 記録を追加 form and the
   draft. Loaded by post-lazy.js only when posting starts, after every other script. The functions that other
   scripts call by name are put in window.aoPost.real; post-lazy.js keeps the public names.
   ============================================================ */
// ========================================
// CONTRIBUTE FORM - Full functionality
// ========================================
(function() {
  var contributeGenus = document.querySelector('#page-contribute .form-select');
  var contributeName = document.getElementById('cultivar-name-input');
  // Set aria-required on required fields
  if (contributeGenus) contributeGenus.setAttribute('aria-required', 'true');
  if (contributeName) contributeName.setAttribute('aria-required', 'true');
  var duplicateAlert = document.getElementById('duplicate-alert');
  var contributeDesc = document.getElementById('sf-notes'); // 補足欄
  var contributeSourceInput = document.querySelector('#page-contribute input[type="url"]');
  var contributeSourceBtn = contributeSourceInput ? contributeSourceInput.parentElement.querySelector('.btn--secondary') : null;
  var contributeSourceList = document.querySelector('#page-contribute .source-list');
  var submitBtn = document.querySelector('#page-contribute .btn--primary.btn--block');
  // Type-specific field containers
  var speciesFields = document.getElementById('species-fields');
  var cloneFields = document.getElementById('clone-fields');
  var hybridFields = document.getElementById('hybrid-fields');
  var seedlingFields = document.getElementById('seedling-fields');
  // Formula inputs per type (clone uses #formula-inputs, hybrid uses #hybrid-formula-inputs, seedling uses #seedling-formula-inputs)
  var formulaSection = document.querySelector('#page-contribute #formula-inputs');
  var formulaParentA, formulaParentB;
  if (formulaSection) {
    var inputs = formulaSection.querySelectorAll('.form-input');
    formulaParentA = inputs[0];
    formulaParentB = inputs[1];
  }
  // Hybrid formula
  var hybridFormulaSection = document.getElementById('hybrid-formula-inputs');
  var hybridFormulaA, hybridFormulaB;
  if (hybridFormulaSection) {
    var hInputs = hybridFormulaSection.querySelectorAll('.form-input');
    hybridFormulaA = hInputs[0];
    hybridFormulaB = hInputs[1];
  }
  // Seedling formula
  var seedlingFormulaSection = document.getElementById('seedling-formula-inputs');
  var seedlingFormulaA, seedlingFormulaB;
  if (seedlingFormulaSection) {
    var sInputs = seedlingFormulaSection.querySelectorAll('.form-input');
    seedlingFormulaA = sInputs[0];
    seedlingFormulaB = sInputs[1];
  }
  // Helper to get active formula inputs based on type
  function getActiveFormula(type) {
    if (type === 'hybrid') return { a: hybridFormulaA, b: hybridFormulaB };
    if (type === 'seedling') return { a: seedlingFormulaA, b: seedlingFormulaB };
    if (type === 'clone') return { a: formulaParentA, b: formulaParentB };
    return { a: null, b: null };
  }

  // Sources management
  var contributeSources = [];

  // ---- Edit mode state ----
  var editMode = false;
  var editCultivarKey = null; // original full name (key in cultivarData)
  var editCultivarId = null;  // DB id for delete
  var contributePageTitle = document.getElementById('contribute-page-title');
  var contributePageDesc = document.getElementById('contribute-page-desc');
  var contributeSubmitBtn = document.getElementById('contribute-submit-btn');

  window.aoPost.real.enterEditMode = function(cultivarName, _unused, cultivarIdFromDetail) {
    // Find the cultivar in data - try exact match first, then with [Seedling] suffix
    var data = cultivarData[cultivarName] || cultivarData[cultivarName + ' [Seedling]'];
    var key = cultivarData[cultivarName] ? cultivarName : (cultivarData[cultivarName + ' [Seedling]'] ? cultivarName + ' [Seedling]' : null);
    if (!data || !key) {
      // Fallback: search case-insensitively
      Object.keys(cultivarData).forEach(function(k) {
        if (k.replace(' [Seedling]', '') === cultivarName) {
          data = cultivarData[k];
          key = k;
        }
      });
    }
    if (!data || !key) return;
    // If this is a seedling, ensure key includes [Seedling] suffix (DB stores it that way)
    if (data._type === 'seedling' && key.indexOf('[Seedling]') === -1) {
      var seedlingKey = key + ' [Seedling]';
      if (cultivarData[seedlingKey]) {
        key = seedlingKey;
      } else {
        // Also register under the [Seedling] key for consistency
        cultivarData[seedlingKey] = data;
        key = seedlingKey;
      }
    }

    editMode = true;
    editCultivarKey = key;
    editCultivarId = cultivarIdFromDetail || null;

    // Update page title and button
    if (contributePageTitle) contributePageTitle.textContent = t('edit_title');
    if (contributePageDesc) contributePageDesc.textContent = t('edit_desc');
    if (contributeSubmitBtn) contributeSubmitBtn.textContent = t('btn_update');

    // Determine genus and short name
    var genus = '';
    var shortName = '';
    var type = data._type || 'species';
    (window._generaData || []).forEach(function(gObj) {
      if (key.toLowerCase().startsWith(gObj.name.toLowerCase())) {
        genus = gObj.name;
        shortName = key.replace(gObj.name + ' ', '').replace(' [Seedling]', '').replace(/^'|'$/g, '');
      }
    });

    // Pre-fill genus
    if (contributeGenus && genus) {
      contributeGenus.value = genus;
      contributeGenus.dispatchEvent(new Event('change'));
    }

    // Pre-fill name (and the split name builder)
    if (contributeName) contributeName.value = shortName;
    if (window.nameBuilderParse) window.nameBuilderParse(shortName, type);

    // Pre-fill type
    var typeRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="' + type + '"]');
    if (typeRadio) {
      typeRadio.checked = true;
      typeRadio.dispatchEvent(new Event('change'));
    }
    if (window.aoSetKind && window.EntryMeta) window.aoSetKind(window.EntryMeta.parentage({ type: type, tags: (data && data._tags) || [] }), type === 'clone');

    // Pre-fill structured fields from first non-formula origin
    var editStructured = null;
    if (data.origins) {
      for (var i = 0; i < data.origins.length; i++) {
        if (data.origins[i]._type !== 'formula' && data.origins[i].structured) {
          editStructured = data.origins[i].structured;
          break;
        }
      }
    }

    // Pre-fill 補足欄 (shared textarea)
    if (contributeDesc) {
      contributeDesc.value = '';
      // only the notes themselves: copying the body here made notes repeat the text on save (BOARD 10-08)
      if (editStructured && editStructured.notes) contributeDesc.value = editStructured.notes;
    }

    // Pre-fill type-specific structured fields
    if (editStructured) {
      if (type === 'species') {
        var v;
        if (editStructured.species_subcategory) setSubcategory(editStructured.species_subcategory);
        v = document.getElementById('sf-author-name'); if (v) v.value = editStructured.author_name || '';
        v = document.getElementById('sf-publication-year'); if (v) v.value = editStructured.publication_year || '';
        v = document.getElementById('sf-collector'); if (v) v.value = editStructured.collector || '';
        v = document.getElementById('sf-collection-year'); if (v) v.value = editStructured.collection_year || '';
        v = document.getElementById('sf-type-locality'); if (v) v.value = editStructured.type_locality || '';
        v = document.getElementById('sf-known-habitats'); if (v) v.value = editStructured.known_habitats || '';
      } else if (type === 'clone') {
        var v;
        v = document.getElementById('sf-clone-namer'); if (v) v.value = editStructured.namer || '';
        v = document.getElementById('sf-clone-naming-year'); if (v) v.value = editStructured.naming_year || '';
      } else if (type === 'hybrid') {
        var v;
        v = document.getElementById('sf-hybrid-breeder'); if (v) v.value = editStructured.breeder || '';
        v = document.getElementById('sf-hybrid-naming-year'); if (v) v.value = editStructured.naming_year || '';
      } else if (type === 'seedling') {
        var v;
        v = document.getElementById('sf-sowing-date'); if (v) v.value = editStructured.sowing_date || '';
      }
    }

    // Pre-fill formula from structured or legacy data.formula
    var editFormula = (editStructured && editStructured.formula) || data.formula;
    if (editFormula) {
      var f = getActiveFormula(type);
      if (f.a) f.a.value = editFormula.parentA || '';
      if (f.b) f.b.value = editFormula.parentB || '';
    }

    // Pre-fill creator name
    var creatorInput = document.getElementById('creator-name-input');
    if (creatorInput) {
      creatorInput.value = (editStructured && editStructured.breeder) || (data.formula && data.formula.creatorName) || data._creatorName || '';
    }

    // Pre-fill citation links into source list
    if (editStructured && editStructured.citation_links && editStructured.citation_links.length > 0) {
      contributeSources = editStructured.citation_links.map(function(l) { return typeof l === 'string' ? l : l.url; });
      renderContributeSources();
    }

    // Pre-fill parent photos (show existing images in preview with × to remove)
    editParentPhotosBefore = data.formula ? { mother: data.formula.motherPhoto || null, father: data.formula.fatherPhoto || null } : null;
    if (data.formula && type === 'seedling') {
      var _sb = window._supabaseClient;
      ['mother', 'father'].forEach(function(role) {
        var photoPath = role === 'mother' ? data.formula.motherPhoto : data.formula.fatherPhoto;
        var preview = document.getElementById(role + '-preview');
        var uploadArea = document.getElementById(role + '-upload');
        var fileInput = document.getElementById(role + '-photo-input');
        if (photoPath && _sb && preview) {
          var pv = /^pv:/.test(photoPath);
          var url = window.aoParentPhotoUrl ? window.aoParentPhotoUrl(photoPath) : _sb.storage.from('gallery-images').getPublicUrl(photoPath).data.publicUrl;
          preview.innerHTML = '<div class="photo-preview">' +
            '<img src="' + escHtml(url) + '"' + (pv ? ' data-pv-parent="' + escHtml(photoPath) + '"' : '') + ' class="photo-preview__img" alt="選んだ写真（タップで変更）" title="クリックで写真を変更">' +
            '<span class="photo-tap-hint" aria-hidden="true">タップで変更</span>' +
            '<button type="button" class="parent-photo-remove photo-preview__remove" aria-label="この写真を外す">&times;</button>' +
            '</div>';
          if (uploadArea) uploadArea.style.display = 'none';
          if (pv && window.aoFillParentPhotos) window.aoFillParentPhotos(preview);
          // Click image to replace
          preview.querySelector('img').addEventListener('click', function() {
            if (fileInput) fileInput.click();
          });
          // Click × to remove
          preview.querySelector('.parent-photo-remove').addEventListener('click', function(e) {
            e.stopPropagation();
            preview.innerHTML = '';
            if (uploadArea) uploadArea.style.display = '';
            if (role === 'mother') { motherPhotoFile = null; data.formula.motherPhoto = null; }
            else { fatherPhotoFile = null; data.formula.fatherPhoto = null; }
          });
        }
      });
    }

    // Pre-fill sources from first non-formula origin
    contributeSources = [];
    if (data.origins) {
      for (var i = 0; i < data.origins.length; i++) {
        if (data.origins[i]._type !== 'formula' && data.origins[i].sources) {
          data.origins[i].sources.forEach(function(s) {
            if (s.text) contributeSources.push(s.text);
          });
          break;
        }
      }
    }
    renderContributeSources();

    // Pre-load existing gallery images as previews with × to delete
    var editDisplayName = key.replace(' [Seedling]', '');
    var _sbForGallery = window._supabaseClient;
    if (_sbForGallery) {
      _sbForGallery.from('cultivar_images')
        .select('id, storage_path, caption, link_url, display_order')
        .eq('cultivar_name', editDisplayName)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false })
        .then(function(res) {
          if (res.error || !res.data || res.data.length === 0) return;
          var editImages = res.data;

          function renderEditImagePreviews() {
            var previewEl = document.getElementById('contribute-preview');
            if (!previewEl) return;
            previewEl.innerHTML = '';
            editImages.forEach(function(img, idx) {
              // 12-11: the small copy, not the original (phone photos are 1.5–5 MB each); the original only when no copy can be made
              var url = (typeof window.galleryImg === 'function' && window.galleryImg(img.storage_path, 320)) ||
                _sbForGallery.storage.from('gallery-images').getPublicUrl(img.storage_path).data.publicUrl;
              var alt = '登録済みの写真 ' + (idx + 1) + (img.caption ? '（' + img.caption + '）' : '');
              var item = document.createElement('div');
              item.className = 'upload-preview__item';
              item.setAttribute('data-image-id', img.id);
              item.setAttribute('data-storage-path', img.storage_path);
              item.innerHTML =
                '<div class="upload-preview__img-wrap">' +
                  '<img class="upload-preview__img" src="' + escHtml(url) + '" alt="' + escHtml(alt) + '" title="登録済みの写真" loading="lazy" decoding="async">' +
                  '<button type="button" class="upload-preview__remove" data-image-id="' + escHtml(img.id) + '" data-storage-path="' + escHtml(img.storage_path) + '" data-idx="' + idx + '" aria-label="この写真を削除">&times;</button>' +
                '</div>' +
                '<div class="upload-preview__meta">' +
                  '<label class="upload-preview__field"><span class="upload-preview__label">補足</span>' +
                    '<input type="text" placeholder="撮影日など" data-image-id="' + escHtml(img.id) + '" data-field="caption" value="' + escHtml(img.caption || '') + '"></label>' +
                  '<label class="upload-preview__field"><span class="upload-preview__label">リンク</span>' +
                    '<input type="url" placeholder="https://" inputmode="url" data-image-id="' + escHtml(img.id) + '" data-field="link_url" value="' + escHtml(img.link_url || '') + '"></label>' +
                '</div>';
              previewEl.appendChild(item);
            });
            // Attach × handlers to delete from DB
            previewEl.querySelectorAll('.upload-preview__remove').forEach(function(btn) {
              btn.addEventListener('click', function(e) {
                e.stopPropagation();
                var imageId = this.getAttribute('data-image-id');
                var storagePath = this.getAttribute('data-storage-path');
                var idx = parseInt(this.getAttribute('data-idx'), 10);
                if (!confirm('この画像を削除しますか？')) return;
                // a private seedling's photo (pv:) is in private-images
                var _pvf = /^pv:/.test(storagePath || '');
                _sbForGallery.storage.from(_pvf ? 'private-images' : 'gallery-images').remove([_pvf ? storagePath.slice(3) : storagePath]).then(function() {
                  return _sbForGallery.from('cultivar_images').delete().eq('id', imageId);
                }).then(function() {
                  editImages.splice(idx, 1);
                  renderEditImagePreviews();
                  showToast(t('toast_image_deleted'));
                }).catch(function(err) {
                  showToast('画像削除エラー: ' + (err.message || err), true);
                });
              });
            });
            // Attach caption/link save handlers (save on blur)
            previewEl.querySelectorAll('.upload-preview__meta input').forEach(function(inp) {
              inp.addEventListener('blur', function() {
                var imageId = this.getAttribute('data-image-id');
                var field = this.getAttribute('data-field');
                var val = this.value.trim();
                if (field === 'link_url' && val && !(/^https?:\/\/[^\s<>"]+$/i.test(val) && val.length <= 500)) {
                  showToast('リンクは http:// か https:// で始まるURLを入れてください', true);
                  return;
                }
                var updates = {};
                updates[field] = val || null;
                _sbForGallery.from('cultivar_images').update(updates).eq('id', imageId).then(function(res) {
                  if (res.error) console.warn('Failed to update image ' + field + ':', res.error);
                });
              });
            });
            // Attach unified move buttons (function defined in gallery IIFE, exposed on window)
            if (typeof window.attachUnifiedMoveButtons === 'function') {
              window.attachUnifiedMoveButtons(previewEl);
            }
          }

          renderEditImagePreviews();
        });
    }

    // Hide duplicate alert
    if (duplicateAlert) duplicateAlert.style.display = 'none';

    // Disable genus and name fields (can't change the identity without edit key)
    if (contributeGenus) contributeGenus.disabled = true;
    if (contributeName) contributeName.disabled = true;
    // Disable type radios
    document.querySelectorAll('#page-contribute input[name="cultivar-type"], #page-contribute input[name="cultivar-parentage"], #kind-clone, #page-contribute input[name="kind-clone-yn"]').forEach(function(r) { r.disabled = true; });

    // Unlock genus, name, type fields
    if (contributeGenus) contributeGenus.disabled = false;
    if (contributeName) contributeName.disabled = false;
    document.querySelectorAll('#page-contribute input[name="cultivar-type"], #page-contribute input[name="cultivar-parentage"], #kind-clone, #page-contribute input[name="kind-clone-yn"]').forEach(function(r) { r.disabled = false; });

    // Show delete button in edit mode
    var editDeleteBtn = document.getElementById('edit-delete-btn');
    if (editDeleteBtn) editDeleteBtn.style.display = '';
  };

  window.aoPost.real.isContributeEditMode = function() { return editMode; };
  window.aoPost.real.exitEditMode = function() {
    editMode = false;
    editCultivarKey = null;
    editCultivarId = null;

    // Restore page title and button
    if (contributePageTitle) contributePageTitle.textContent = t('contribute_title');
    if (contributePageDesc) contributePageDesc.textContent = t('contribute_desc');
    if (contributeSubmitBtn) contributeSubmitBtn.textContent = t('btn_submit');

    // Re-enable fields
    if (contributeGenus) contributeGenus.disabled = false;
    if (contributeName) contributeName.disabled = false;
    document.querySelectorAll('#page-contribute input[name="cultivar-type"], #page-contribute input[name="cultivar-parentage"], #kind-clone, #page-contribute input[name="kind-clone-yn"]').forEach(function(r) { r.disabled = false; });

    // Reset form
    if (contributeName) contributeName.value = '';
    if (window.nameBuilderReset) window.nameBuilderReset();
    if (contributeDesc) contributeDesc.value = '';
    if (contributeGenus) contributeGenus.selectedIndex = 0;
    var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
    if (speciesRadio) { speciesRadio.checked = true; speciesRadio.dispatchEvent(new Event('change')); }
    // Clear all formula inputs
    if (formulaParentA) formulaParentA.value = '';
    if (formulaParentB) formulaParentB.value = '';
    if (hybridFormulaA) hybridFormulaA.value = '';
    if (hybridFormulaB) hybridFormulaB.value = '';
    if (seedlingFormulaA) seedlingFormulaA.value = '';
    if (seedlingFormulaB) seedlingFormulaB.value = '';
    // Clear structured fields
    ['sf-author-name','sf-publication-year','sf-collector','sf-collection-year','sf-type-locality','sf-known-habitats',
     'sf-clone-namer','sf-clone-naming-year','sf-hybrid-breeder','sf-hybrid-naming-year','sf-sowing-date'].forEach(function(id) {
      var el = document.getElementById(id); if (el) el.value = '';
    });
    contributeSources = [];
    renderContributeSources();
    if (duplicateAlert) duplicateAlert.style.display = 'none';

    // Reset parent photo previews
    ['mother', 'father'].forEach(function(role) {
      var preview = document.getElementById(role + '-preview');
      var uploadArea = document.getElementById(role + '-upload');
      if (preview) preview.innerHTML = '';
      if (uploadArea) uploadArea.style.display = '';
    });

    // Reset gallery preview
    var contributePreviewEl = document.getElementById('contribute-preview');
    if (contributePreviewEl) contributePreviewEl.innerHTML = '';
    if (typeof window.resetContributeImages === 'function') window.resetContributeImages();

    // Reset creator name
    var creatorInput = document.getElementById('creator-name-input');
    if (creatorInput) creatorInput.value = '';

    // Hide and reset delete button
    var editDeleteBtn = document.getElementById('edit-delete-btn');
    if (editDeleteBtn) {
      editDeleteBtn.style.display = 'none';
      editDeleteBtn.disabled = false;
      editDeleteBtn.textContent = '\uD83D\uDDD1 この品種を削除';
    }
  };

  // Edit-mode delete handler
  document.addEventListener('click', function(e) {
    var btn = e.target.closest('#edit-delete-btn');
    if (!btn || !editMode || !editCultivarKey) return;
    if (!confirm('「' + editCultivarKey + '」を削除しますか？この操作は取り消せません。')) return;

    var sbClient = window._supabaseClient;
    if (!sbClient) { showToast('データベース接続エラー', true); return; }
    if (!window._currentUser) { showToast('削除するにはログインが必要です', true); return; }
    if (!editCultivarId) { showToast('品種IDが不明です', true); return; }

    btn.disabled = true;
    btn.textContent = '削除中...';

    // the record's parent photos, removed with it (12-13)
    var _delEntry = (typeof cultivarData !== 'undefined') && cultivarData[editCultivarKey];
    var _delPhotos = [];
    [editParentPhotosBefore, _delEntry && _delEntry.formula].forEach(function(f) {
      if (f) ['mother', 'father'].forEach(function(r) { var p = f[r] || f[r + 'Photo']; if (p && _delPhotos.indexOf(p) === -1) _delPhotos.push(p); });
    });
    var deletePromise = sbClient.rpc('delete_with_edit_key_hash', {
      p_cultivar_id: editCultivarId
    });
    deletePromise.then(function(res) {
      if (res.error) throw new Error(res.error.message);
      var result = res.data;
      if (result && !result.success) throw new Error(result.error || 'Failed');
      if (_delPhotos.length && window.aoRemoveParentPhotos) window.aoRemoveParentPhotos(_delPhotos);

      // Remove DOM row
      var rows = document.querySelectorAll('.cultivar-row');
      rows.forEach(function(row) {
        var nameEl = row.querySelector('.cultivar-row__name');
        if (nameEl && nameEl.getAttribute('data-key') === editCultivarKey) row.remove();
      });
      window.exitEditMode();
      navigateTo('top');
      showToast(t('toast_cultivar_deleted'));
    }).catch(function(err) {
      btn.disabled = false;
      btn.textContent = '\uD83D\uDDD1 この品種を削除';
      showToast('削除エラー: ' + err.message, true);
    });
  });

  // Clear example sources on load
  if (contributeSourceList) contributeSourceList.innerHTML = '';

  function renderContributeSources() {
    if (!contributeSourceList) return;
    contributeSourceList.innerHTML = '';
    contributeSources.forEach(function(url, i) {
      var div = document.createElement('div');
      div.className = 'source-list__item';
      div.innerHTML = '<a href="#">' + escHtml(url) + '</a><span class="source-list__remove" data-source-idx="' + i + '">&times;</span>';
      contributeSourceList.appendChild(div);
    });
  }

  // Add source button
  if (contributeSourceBtn) {
    contributeSourceBtn.addEventListener('click', function(e) {
      e.preventDefault();
      if (!contributeSourceInput) return;
      var url = contributeSourceInput.value.trim();
      if (!url) return;
      if (!/^https?:\/\/.+/i.test(url)) { showToast(t('toast_url_invalid'), true); return; }
      contributeSources.push(url);
      contributeSourceInput.value = '';
      renderContributeSources();
    });
  }

  // Remove source click
  if (contributeSourceList) {
    contributeSourceList.addEventListener('click', function(e) {
      var removeBtn = e.target.closest('.source-list__remove');
      if (removeBtn) {
        var idx = parseInt(removeBtn.getAttribute('data-source-idx'), 10);
        if (!isNaN(idx)) {
          contributeSources.splice(idx, 1);
          renderContributeSources();
        }
      }
    });
  }

  // Show/hide seedling radio based on genus
  var seedlingRadioLabel = document.querySelector('#page-contribute input[name="cultivar-type"][value="seedling"]');
  if (seedlingRadioLabel) seedlingRadioLabel = seedlingRadioLabel.closest('label');
  function updateSeedlingVisibility() {
    var genus = contributeGenus ? contributeGenus.value.toLowerCase() : '';
    var list = window.SEEDLING_GENERA || SEEDLING_GENERA || [];
    // The option stays visible. It is only disabled when a genus is chosen that keeps no seedling notes
    // (before the genera table has loaded, or with no genus chosen yet, leave it enabled).
    var hasSeedlings = !genus || list.length === 0 || list.indexOf(genus) !== -1;
    if (seedlingRadioLabel) {
      seedlingRadioLabel.style.display = '';
      seedlingRadioLabel.classList.toggle('form-radio--disabled', !hasSeedlings);
      var input = seedlingRadioLabel.querySelector('input');
      if (input) input.disabled = !hasSeedlings;
      seedlingRadioLabel.title = hasSeedlings ? '' : 'この属では実生ノートを受け付けていません';
    }
    // If seedling is selected but genus doesn't support it, switch to species
    var checked = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
    if (checked && checked.value === 'seedling' && !hasSeedlings) {
      var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
      if (speciesRadio) { speciesRadio.checked = true; speciesRadio.dispatchEvent(new Event('change')); }
    }
  }
  if (contributeGenus) {
    contributeGenus.addEventListener('change', updateSeedlingVisibility);
  }
  window.aoPost.real.updateSeedlingVisibility = updateSeedlingVisibility;
  updateSeedlingVisibility();

  // Show/hide structured fields based on type
  var originAiHint = document.getElementById('origin-ai-hint');
  function updateAiAutofillVisibility() {
    var aiContainer = document.getElementById('ai-autofill-container');
    if (!aiContainer) return;
    var checkedRadio = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
    var currentType = checkedRadio ? checkedRadio.value : 'species';
    aiContainer.classList.toggle('d-none', currentType !== 'species');
  }

  function showTypeFields(type) {
    if (speciesFields) speciesFields.classList.toggle('d-none', type !== 'species');
    if (cloneFields) cloneFields.classList.toggle('d-none', type !== 'clone');
    if (hybridFields) hybridFields.classList.toggle('d-none', type !== 'hybrid');
    if (seedlingFields) seedlingFields.classList.toggle('d-none', type !== 'seedling');
    // Show/hide clone image hint
    var cloneImageHint = document.getElementById('clone-image-hint');
    if (cloneImageHint) cloneImageHint.classList.toggle('d-none', type !== 'clone');
    // Re-render image preview to switch between clone select UI and normal text input
    if (typeof renderContributePreview === 'function' && document.getElementById('contribute-preview') && document.getElementById('contribute-preview').children.length > 0) {
      renderContributePreview();
    }
    // Show/hide species subcategory chips and reset to default when switching back
    var subcatContainer = document.getElementById('species-subcategory');
    if (subcatContainer) {
      subcatContainer.classList.toggle('d-none', type !== 'species');
      if (type === 'species') setSubcategory('species');
    }
    if (originAiHint) {
      // AI research covers species (auto-fill button) and clones (on registration).
      // Hybrids are researched only on request; seedlings never are.
      if (type === 'species') { originAiHint.textContent = '「AI自動記入」で学名データベースから記載者・発表年・産地を取得できます'; originAiHint.classList.remove('d-none'); }
      else if (type === 'clone') { originAiHint.textContent = t('clone_ai_hint'); originAiHint.classList.remove('d-none'); }
      else if (type === 'hybrid') { originAiHint.textContent = 'Hybrid は書いた内容のまま載ります。AI の調査が要るときは、登録のあと名前のページの「その他」から「再調査を依頼」できます'; originAiHint.classList.remove('d-none'); }
      else { originAiHint.classList.add('d-none'); }
    }
    // Show/hide parent photos section for seedlings
    var parentPhotosSection = document.getElementById('parent-photos-section');
    if (parentPhotosSection) parentPhotosSection.style.display = type === 'seedling' ? '' : 'none';
    updateAiAutofillVisibility();
  }
  // Revert the type selection back to species (used when seedling is not allowed)
  function revertToSpecies(radio) {
    radio.checked = false;
    var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
    if (speciesRadio) { speciesRadio.checked = true; }
    if (window.aoSetKind) window.aoSetKind('species', false); // the two kind controls follow (11-25)
    showTypeFields('species');
  }


  // Saves one 原種Clone（ネームド個体） under its species (target: { id, name, genus }); resolves with the stored name.
  // Shared by the compact form and the page for it (named.js, 12-01).
  window.aoSaveIndividual = function(target, f) {
    var code = f.code, namer = String(f.namer || '').trim(), year = f.year || null, note = f.note || '';
    var acq = f.acq || '', from = f.from || '', region = acq === 'wild' ? (f.region || '') : '';
    // a number is someone's number: the same 'RA1' from another person is another plant, kept under its own name (11-03)
    var fullName = target.name + " '" + code + "'";
    var sameKeeper = function(e) {
      var o = (e && e.origins && e.origins[0]) || {}, s = o.structured || {};
      return String(s.namer || s.introduced_by || o.discoverer_or_breeder || '').trim().toLowerCase() === namer.toLowerCase();
    };
    if (cultivarData[fullName]) {
      if (sameKeeper(cultivarData[fullName])) return Promise.reject(new Error(t('individual_dup')));
      // a namer may be unknown (12-01): then the poster's own name tells the two apart
      var keeper = namer || (window._currentUser && window._profileCache && window._profileCache[window._currentUser.id]) || '';
      if (!keeper) return Promise.reject(new Error(t('individual_dup')));
      fullName = target.name + " '" + code + "' (" + keeper + ")";
      if (cultivarData[fullName]) return Promise.reject(new Error(t('individual_dup')));
    }
    var today = new Date().toISOString().split('T')[0];
    // a number is given, not bred or published: 「〜がつけた番号・名前」 (board 15 T1)
    var bodyJp = namer
      ? "'" + code + "' は、" + namer + ' が' + (year ? ' ' + year + ' 年に' : '') + ' ' + target.name + ' の 1 株につけた番号・名前。' + (note ? note : '')
      : "'" + code + "' は、" + (year ? year + ' 年に ' : '') + target.name + ' の 1 株につけられた番号・名前（つけた人はわかっていない）。' + (note ? note : '');
    // the site's own sentence has an English twin; a note is the person's words and is translated with the owner's
    // approval like any other record (11-27), so the English twin is kept only when there is no note
    var bodyEn = note ? '' : namer
      ? "'" + code + "' is the number or name " + namer + ' gave to one plant of ' + target.name + (year ? ' in ' + year : '') + '.'
      : "'" + code + "' is the number or name given to one plant of " + target.name + (year ? ' in ' + year : '') + '; who gave it is not known.';
    var origin = { body: bodyJp, body_en: bodyEn, trust: 30, trustClass: 'trust--low', source_type: 'manual', source_tier: null, source_name: '', source_url: '', source_language: 'ja',
      parentage: null, discovery_year: year, discoverer_or_breeder: null, native_region: null, first_description: null,
      structured: { origin_type: 'clone', namer: namer || null, naming_year: year, notes: note || '', citation_links: [],
        individual_code: code, acquisition: acq || null, acquired_from: from || null, origin_region: region || null },
      author: { isAI: false, name: 'User', date: today }, sources: [], votes: { agree: 0, disagree: 0 }, verified: false };
    var spId = parseInt(target.id, 10) || null;
    var entry = { origins: [origin], _tags: ['individual'], _selectedFrom: spId, _type: 'clone', _created_at: new Date().toISOString() };
    return addUserCultivar(fullName, entry, { genus: target.genus, type: 'clone', meta: { selected_from_id: spId, tags: ['individual'] } })
      .then(function(rpc) {
        entry._id = rpc && rpc.id ? rpc.id : null;
        entry._userId = window._currentUser.id;
        entry._posterName = (window._profileCache && window._profileCache[window._currentUser.id]) || '';
        cultivarData[fullName] = entry;
        var slug = String(target.genus).toLowerCase();
        if (!_genusItems[slug]) _genusItems[slug] = [];
        _genusItems[slug].push({ fullName: fullName, entry: entry, meta: { genus: target.genus, type: 'clone', created_at: entry._created_at, user_id: entry._userId, id: entry._id } });
        return fullName;
      }, function(err) {
        var msg = (err && err.message) || String(err);
        throw new Error(/duplicate|unique/i.test(msg) ? t('individual_dup') : msg);
      });
  };
  // ---- Individuals: "+ 個体を追加" on a species page opens this compact form (species fixed) ----
  (function individualForm() {
    var page = document.getElementById('page-contribute'), form = document.getElementById('individual-form');
    if (!page || !form) return;
    var target = null;
    var $ = function(id) { return document.getElementById(id); };
    window.aoPost.real.setIndividualMode = function(tgt) {
      target = tgt;
      page.classList.toggle('contribute--individual', !!tgt);
      var title = $('contribute-page-title'), desc = $('contribute-page-desc');
      if (tgt) {
        $('ind-species').textContent = tgt.name;
        $('ind-code').value = ''; $('ind-year').value = ''; $('ind-note').value = ''; $('ind-acq').value = ''; $('ind-from').value = ''; $('ind-region').value = '';
        $('ind-region-group').classList.add('d-none');
        $('ind-namer').value = (window._currentUser && window._profileCache && window._profileCache[window._currentUser.id]) || '';
        if (title) title.textContent = t('individual_form_title');
        if (desc) desc.textContent = t('individual_form_desc');
        setTimeout(function() { $('ind-code').focus(); }, 60);
      } else {
        if (title) title.textContent = t('contribute_title');
        if (desc) desc.textContent = t('contribute_desc');
      }
    };
    $('ind-code').addEventListener('input', function() {
      var code = this.value.replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim();
      $('ind-preview').textContent = target && code ? target.name + " '" + code + "'" : '';
    });
    // a collecting locality belongs to a wild-collected plant only (board 15 T5)
    $('ind-acq').addEventListener('change', function() { $('ind-region-group').classList.toggle('d-none', this.value !== 'wild'); });
    $('ind-cancel').addEventListener('click', function(e) {
      e.preventDefault();
      if (target && target.name) navigateTo('cultivar', { cultivar: target.name }); else navigateTo('top');
    });
    $('ind-submit').addEventListener('click', function(e) {
      e.preventDefault();
      if (!target) return;
      if (!window._currentUser) { if (window.requireLogin) window.requireLogin({ a: 'individual', target: target, path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute' }); else showToast(t('individual_login'), true); return; }
      if (window.aoNameGate && window.aoNameGate()) return;
      var code = $('ind-code').value.replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim();
      if (!code) { showToast(t('individual_code_required'), true); $('ind-code').focus(); return; }
      var namer = $('ind-namer').value.trim(), year = parseInt($('ind-year').value, 10) || null, note = $('ind-note').value.trim();
      if (!namer) { showToast(t('individual_namer_required'), true); $('ind-namer').focus(); return; }
      var indYp = aoYearProblem(AO_YEAR_FIELDS.ind);
      if (indYp) { showToast(indYp.msg, true); indYp.el.focus(); return; }
      var acq = $('ind-acq').value, from = $('ind-from').value.trim(), region = acq === 'wild' ? $('ind-region').value.trim() : '';
      var btn = this; btn.disabled = true;
      window.aoSaveIndividual(target, { code: code, namer: namer, year: year, note: note, acq: acq, from: from, region: region })
        .then(function(fullName) {
          btn.disabled = false;
          showToast(t('individual_saved'));
          window.setIndividualMode(null);
          navigateTo('cultivar', { cultivar: fullName });
        })
        .catch(function(err) {
          btn.disabled = false;
          var msg = (err && err.message) || String(err);
          showToast(/duplicate|unique/i.test(msg) ? t('individual_dup') : msg, true);
        });
    });
  })();

  document.querySelectorAll('#page-contribute input[name="cultivar-type"]').forEach(function(radio) {
    radio.addEventListener('change', function() {
      // Seedling posting: login required; free up to the server's free_limit (20 until members can join, board 9)
      if (this.value === 'seedling') {
        if (!window._currentUser) {
          revertToSpecies(this);
          if (window.requireLogin) window.requireLogin({ a: 'contribute', type: 'seedling', path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute' });
          else showToast('実生の投稿にはログインが必要です', true);
          return;
        }
        if (!window._MEMBER_PAUSED && !window._isSubscribed && window._supabaseClient) {
          var self = this;
          showTypeFields('seedling');
          window._supabaseClient.rpc('get_seedling_quota').then(function(res) {
            var q = res.data;
            if (!q || !q.success) return; // On error, server-side check still enforces the quota
            if (!q.can_post) {
              revertToSpecies(self);
              showToast('無料投稿枠（' + q.free_limit + '件）を使い切りました', true);
              showPaywallModal('seedling_radio');
            } else {
              var remaining = q.free_limit - q.used;
              showToast('無料投稿枠: あと' + remaining + '件投稿できます');
            }
          });
          return;
        }
      }
      showTypeFields(this.value);
    });
  });
  // Initialize: show species fields by default
  var activeType = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
  showTypeFields(activeType ? activeType.value : 'species');

  // ---- the kind in two parts (owner, 11-25): 原種 / Hybrid / 不明, and Clone as a tick. The hidden type radios stay
  //      the form's state (species / hybrid / clone / seedling) for every other part of the form; these two set them,
  //      and follow them when something else sets them (the post sheet, an edit, a reset) ----
  (function kindAxes() {
    var page = document.getElementById('page-contribute');
    var cloneBox = document.getElementById('kind-clone');
    if (!page || !cloneBox) return;
    var syncing = false;
    var radio = function (name, v) { return page.querySelector('input[name="' + name + '"][value="' + v + '"]'); };
    function choice() { return { parentage: (page.querySelector('input[name="cultivar-parentage"]:checked') || {}).value || 'species', clone: !!cloneBox.checked }; }
    function typeFor(c) { return c.clone ? 'clone' : (c.parentage === 'species' ? 'species' : 'hybrid'); }
    function setParentage(p) { var r = radio('cultivar-parentage', p); if (r) r.checked = true; page.setAttribute('data-parentage', p); }
    function apply() {
      if (syncing) return;
      var c = choice(), r = radio('cultivar-type', typeFor(c));
      page.setAttribute('data-parentage', c.parentage);
      if (r && !r.checked) { syncing = true; r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); syncing = false; }
    }
    // 不明 is always a Clone (owner, 12-02: 「不明は必ず clone の中にあります」): choosing 不明 sets question 2 to
    // はい and takes いいえ away; leaving 不明 puts back the answer that was there before
    var cloneBeforeUnknown = null;
    function lockForUnknown() {
      var unk = choice().parentage === 'unknown';
      if (unk && cloneBeforeUnknown === null) {
        cloneBeforeUnknown = !!cloneBox.checked;
        if (!cloneBox.checked) { cloneBox.checked = true; apply(); }
      } else if (!unk && cloneBeforeUnknown !== null) {
        var was = cloneBeforeUnknown; cloneBeforeUnknown = null;
        if (cloneBox.checked !== was) { cloneBox.checked = was; apply(); }
      }
      yn.forEach(function (r) {
        if (r.value !== 'no') return;
        r.disabled = unk;
        // hide the いいえ row itself too: a stylesheet rule alone was not redrawn in Chrome when 1 changed (12-02)
        var row = r.closest('.form-radio');
        if (row) { if (unk) row.style.setProperty('display', 'none', 'important'); else row.style.removeProperty('display'); }
      });
      showYn();
    }
    // question 2 (はい / いいえ) is the box's face: a choice there sets the box; the box set from elsewhere shows there
    var yn = page.querySelectorAll('input[name="kind-clone-yn"]');
    function showYn() { yn.forEach(function (r) { r.checked = (r.value === 'yes') === !!cloneBox.checked; }); }
    yn.forEach(function (r) {
      r.addEventListener('change', function () {
        if (!r.checked) return;
        cloneBox.checked = r.value === 'yes';
        cloneBox.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    page.querySelectorAll('input[name="cultivar-parentage"]').forEach(function (r) { r.addEventListener('change', function () { apply(); lockForUnknown(); }); });
    cloneBox.addEventListener('change', apply);
    cloneBox.addEventListener('change', showYn);
    page.querySelectorAll('input[name="cultivar-type"]').forEach(function (r) {
      r.addEventListener('change', function () {
        if (syncing || !r.checked) return;
        if (r.value === 'species') { setParentage('species'); cloneBox.checked = false; }
        else if (r.value === 'hybrid') { if (choice().parentage !== 'hybrid') setParentage('hybrid'); cloneBox.checked = false; }  // a Clone-less name is never 不明
        else if (r.value === 'clone') cloneBox.checked = true;
        cloneBeforeUnknown = null;
        lockForUnknown();
      });
    });
    // what the review shows, and the tag the record keeps
    window.aoKindChoice = function () {
      var c = choice(), t = typeFor(c);
      c.type = t;
      c.label = window.EntryMeta ? window.EntryMeta.kind({ type: t, tags: t === 'species' ? [] : ['parentage:' + c.parentage] }) : t;
      return c;
    };
    window.aoKindTags = function (type) { return type === 'clone' || type === 'hybrid' ? ['parentage:' + choice().parentage] : []; };
    // an edit shows the stored kind (the controls are locked then, like the type radios)
    window.aoSetKind = function (parentage, clone) { setParentage(parentage || 'species'); cloneBox.checked = !!clone; cloneBeforeUnknown = null; showYn(); };
    setParentage(choice().parentage);
    lockForUnknown();
  })();

  // Helper: get selected species subcategory
  function getSelectedSubcategory() {
    var active = document.querySelector('#species-subcategory .chip.active');
    return active ? active.getAttribute('data-subcategory') : 'species';
  }

  // Helper: set species subcategory chip
  function setSubcategory(value) {
    document.querySelectorAll('#species-subcategory .chip').forEach(function(c) {
      c.classList.remove('active');
      if (c.getAttribute('data-subcategory') === value) c.classList.add('active');
    });
  }

  // Type-hint tooltips: mobile tap support & prevent radio toggle
  document.querySelectorAll('.type-hint').forEach(function(hint) {
    hint.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      // Close other open hints
      document.querySelectorAll('.type-hint.active').forEach(function(h) {
        if (h !== hint) h.classList.remove('active');
      });
      hint.classList.toggle('active');
    });
  });
  // Close hints when tapping elsewhere
  document.addEventListener('click', function(e) {
    if (!e.target.closest('.type-hint')) {
      document.querySelectorAll('.type-hint.active').forEach(function(h) { h.classList.remove('active'); });
    }
  });

  // AI auto-fill: show/hide button when name changes
  if (contributeName) {
    contributeName.addEventListener('input', updateAiAutofillVisibility);
  }

  // AI auto-fill click handler
  var aiAutofillBtn = document.getElementById('ai-autofill-btn');
  var aiAutofillStatus = document.getElementById('ai-autofill-status');
  if (aiAutofillBtn) {
    aiAutofillBtn.addEventListener('click', function() {
      var genus = contributeGenus ? contributeGenus.value : '';
      var nameVal = contributeName ? contributeName.value.trim() : '';
      if (!nameVal) { showToast('品種名を入力してください', true); return; }
      if (!genus) { showToast('属を選択してください', true); return; }
      var fullName = genus + ' ' + nameVal;

      aiAutofillBtn.disabled = true;
      aiAutofillBtn.textContent = '調査中...';
      if (aiAutofillStatus) aiAutofillStatus.textContent = 'IPNI/POWOデータベースを検索中...';

      var edgeFnUrl = 'https://jpgbehsrglsiwijglhjo.supabase.co/functions/v1/research-origin';
      // Get auth token (user JWT if logged in, fallback to anon key)
      var tokenPromise;
      try {
        tokenPromise = window._supabaseClient.auth.getSession().then(function(r) {
          return (r.data.session && r.data.session.access_token) ? r.data.session.access_token : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
        });
      } catch(e) {
        tokenPromise = Promise.resolve('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA');
      }
      tokenPromise.then(function(authToken) {
      return fetch(edgeFnUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authToken },
        body: JSON.stringify({ cultivar_name: fullName, genus: genus, type: 'species', preview: true })
      });
      })
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.success && data.structured) {
          var s = data.structured;
          var el;
          el = document.getElementById('sf-author-name');
          if (el && s.author_name && s.author_name !== '不明') el.value = s.author_name;
          el = document.getElementById('sf-publication-year');
          if (el && s.publication_year) el.value = s.publication_year;
          el = document.getElementById('sf-collector');
          if (el && s.collector && s.collector !== '不明') el.value = s.collector;
          el = document.getElementById('sf-collection-year');
          if (el && s.collection_year) el.value = s.collection_year;
          el = document.getElementById('sf-type-locality');
          if (el && s.type_locality && s.type_locality !== '不明') el.value = s.type_locality;
          el = document.getElementById('sf-known-habitats');
          if (el && s.known_habitats) el.value = s.known_habitats;
          // Notes: skip auto-fill for species (user should write manually)
          // Fill citation links
          if (s.citation_links && s.citation_links.length > 0) {
            s.citation_links.forEach(function(link) {
              var url = typeof link === 'string' ? link : link.url;
              if (url && contributeSources.indexOf(url) === -1) contributeSources.push(url);
            });
            renderContributeSources();
          }
          window._aiAutofillUsed = true;
          // remember what the AI wrote, field by field, to mark it on the record (BOARD 10-08)
          window._aiAutofillValues = {};
          ['author_name', 'publication_year', 'collector', 'collection_year', 'type_locality', 'known_habitats'].forEach(function(f) {
            var v = s[f]; if (v != null && v !== '' && v !== '不明') window._aiAutofillValues[f] = String(v);
          });
          if (aiAutofillStatus) aiAutofillStatus.textContent = '記入完了 — 内容を確認してください';
        } else {
          if (aiAutofillStatus) aiAutofillStatus.textContent = 'データが見つかりませんでした';
        }
      })
      .catch(function(err) {
        console.error('AI autofill error:', err);
        if (aiAutofillStatus) aiAutofillStatus.textContent = 'エラーが発生しました';
      })
      .finally(function() {
        aiAutofillBtn.disabled = false;
        aiAutofillBtn.textContent = 'AI自動記入';
      });
    });
  }

  // Parent photo upload handlers
  var motherPhotoFile = null, fatherPhotoFile = null;
  // the parent photos the record had when editing began: a photo replaced or taken off is removed after saving,
  // and all of them when the record is deleted (12-13: the files used to stay, readable by their address)
  var editParentPhotosBefore = null;
  // where a parent photo is stored (forms.js): the owner's private folder for a 非公開 seedling, else the public one
  function parentPhotoTarget(name, role, ext, isPrivate) {
    if (window.aoParentPhotoTarget) return window.aoParentPhotoTarget(name, role, ext, isPrivate);
    var path = 'seedling-parents/' + String(name || '').replace(/[^a-zA-Z0-9]/g, '_') + '/' + role + '_' + Date.now() + '.' + ext;
    return { bucket: 'gallery-images', path: path, stored: path };
  }
  ['mother', 'father'].forEach(function(parent) {
    var uploadArea = document.getElementById(parent + '-upload');
    var fileInput = document.getElementById(parent + '-photo-input');
    var preview = document.getElementById(parent + '-preview');
    if (!uploadArea || !fileInput) return;
    uploadArea.addEventListener('click', function() { fileInput.click(); });
    fileInput.addEventListener('change', function() {
      var file = this.files[0];
      if (!file) return;
      if (!file.type || !file.type.startsWith('image/')) { showToast('画像ファイルのみアップロードできます', true); this.value = ''; return; }
      if (file.size > 20 * 1024 * 1024) { showToast('ファイルサイズは20MB以下にしてください', true); this.value = ''; return; }
      if (parent === 'mother') motherPhotoFile = file; else fatherPhotoFile = file;
      var reader = new FileReader();
      reader.onload = function(e) {
        preview.innerHTML = '<div class="photo-preview">' +
          '<img src="' + e.target.result + '" class="photo-preview__img" alt="選んだ写真（タップで変更）" title="クリックで写真を変更">' +
          '<span class="photo-tap-hint" aria-hidden="true">タップで変更</span>' +
          '<button type="button" class="parent-photo-remove photo-preview__remove" aria-label="この写真を外す">&times;</button>' +
          '</div>';
        uploadArea.style.display = 'none';
        // Click image to re-select
        preview.querySelector('img').addEventListener('click', function() {
          fileInput.click();
        });
        // Click × to remove
        preview.querySelector('.parent-photo-remove').addEventListener('click', function(ev) {
          ev.stopPropagation();
          preview.innerHTML = '';
          uploadArea.style.display = '';
          if (parent === 'mother') motherPhotoFile = null; else fatherPhotoFile = null;
        });
      };
      reader.readAsDataURL(file);
    });
  });

  // ---- One name builder for the duplicate check, the review step and the submit (board 9, T111) ----
  // A Clone/Hybrid name that already carries quotes (an epithet and a cultivar: crystallinum 'Test') keeps them;
  // a bare cultivar name is quoted; a seedling is its cross plus ' [Seedling]'.
  window.buildContributeFullName = function(genus, type, name) {
    name = String(name || '').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
    if (type === 'species') return genus + ' ' + name.replace(/^'+|'+$/g, '');
    // a seedling: only quotes around the whole name come off. Stripping a quote at either end cut the closing quote of
    // its label or of a quoted father: crystallinum × 'Dark Mama' 'HR1 (12-20)
    if (type === 'seedling') return genus + ' ' + name.replace(/^'([^']*)'$/, '$1').replace(/\s*[x×X]\s*(?=[A-Za-z'"])/g, ' × ').replace(/ × self(?![a-z])/gi, ' self').replace(/\s+/g, ' ').trim() + ' [Seedling]';   // a self: 'Angels dream' self (owner 12-20)
    if (type === 'hybrid' && / × /.test(name)) return genus + ' ' + name;   // a cross written as the name (11-27): crystallinum × magnificum
    if (/'[^']+'/.test(name)) return genus + ' ' + name;            // epithet + 'Cultivar' as built by the name fields
    return genus + " '" + name.replace(/^'+|'+$/g, '') + "'";
  };
  // the same entry, however it is written: case, quote marks, spaces, × and the genus prefix of an alias
  function nameKey(s, genus) {
    s = String(s || '').normalize('NFKC').toLowerCase().replace(/[‘’"“”]/g, "'").replace(/\s*[x×]\s*(?=['a-z])/g, ' × ').replace(/\s+/g, ' ').trim();
    if (genus && s.indexOf(genus.toLowerCase() + ' ') !== 0) s = genus.toLowerCase() + ' ' + s;
    return s;
  }
  // exact: stop. Look-alike (folded name or one letter apart): mention it, never link the entries.
  window.findContributeDuplicate = function(fullName, genus) {
    var key = nameKey(fullName, genus), exact = null, near = [];
    var fq = window.foldName ? window.foldName(fullName) : '';
    Object.keys(cultivarData).forEach(function(name) {
      if (exact) return;
      var e = cultivarData[name] || {};
      var keys = [name].concat(e._aliases || []);
      if (keys.some(function(k) { return nameKey(k, genus) === key; })) { exact = name; return; }
      if (fq && window.foldName && keys.some(function(k) { var fk = window.foldName(k); return fk && (fk === fq || (fq.length >= 5 && window.nameNearly && window.nameNearly({ fullName: k, entry: {} }, fullName))); })) {
        if (near.indexOf(name) === -1 && name.replace(' [Seedling]', '') !== fullName.replace(' [Seedling]', '')) near.push(name);
      }
    });
    // 名前なし (sp. #12): each number is its own plant, so the other numbers are not look-alikes
    if (/ sp\. #\d+$/.test(fullName)) near = [];
    return { exact: exact, near: exact ? [] : near.slice(0, 3) };
  };

  // The species page a numbered individual hangs off (owner, 12-01): the one already here (by its name or one of its
  // other names), else a new species row made in the same step with the name only. It carries nothing from the
  // individual's form, so it sits under 「記録が足りない名前」 until someone writes its record, and the quick_post tag
  // lets the people who check new names find it.
  window.aoSpeciesFor = function(genus, epithet) {
    var name = genus + ' ' + String(epithet || '').trim().toLowerCase();
    var hit = cultivarData[name] ? name : window.findContributeDuplicate(name, genus).exact;
    var notSpecies = function(n) { return new Error(currentLang === 'en' ? '"' + n + '" is recorded here, but not as a species. Please check the name.' : '「' + n + '」は原種ではない区分で登録されています。名前を確かめてください'); };
    if (hit && cultivarData[hit]) {
      if (cultivarData[hit]._type !== 'species') return Promise.reject(notSpecies(hit));
      if (cultivarData[hit]._id) return Promise.resolve({ id: cultivarData[hit]._id, name: hit, created: false });
    }
    var sb = window._supabaseClient;
    var look = sb ? sb.from('cultivars').select('id, cultivar_name, type').eq('genus', genus)
      .ilike('cultivar_name', name.replace(/[\\%_]/g, '\\$&')).limit(1) : Promise.resolve({ data: [] });
    return Promise.resolve(look).then(function(res) {
      var row = res && res.data && res.data[0];
      if (row) {
        if (row.type !== 'species') throw notSpecies(row.cultivar_name);
        return { id: row.id, name: row.cultivar_name, created: false };
      }
      var entry = { origins: [], _type: 'species', _tags: ['quick_post'], _created_at: new Date().toISOString() };
      return addUserCultivar(name, entry, { genus: genus, type: 'species', meta: { tags: ['quick_post'] } }).then(function(rpc) {
        entry._id = rpc && rpc.id ? rpc.id : null;
        if (!entry._id) throw new Error(currentLang === 'en' ? 'The species page could not be made.' : '原種のページを作れませんでした');
        entry._userId = window._currentUser ? window._currentUser.id : null;
        entry._posterName = (window._profileCache && entry._userId && window._profileCache[entry._userId]) || '';
        cultivarData[name] = entry;
        var slug = String(genus).toLowerCase();
        if (!_genusItems[slug]) _genusItems[slug] = [];
        _genusItems[slug].push({ fullName: name, entry: entry, meta: { genus: genus, type: 'species', created_at: entry._created_at, user_id: entry._userId, id: entry._id } });
        return { id: entry._id, name: name, created: true };
      });
    });
  };

  // Duplicate detection (skip in edit mode): exact → stop, look-alike → a note only
  if (contributeName && duplicateAlert) {
    contributeName.addEventListener('input', function() {
      if (editMode) { duplicateAlert.style.display = 'none'; return; }
      var inputVal = this.value.trim().toLowerCase();
      if (inputVal.length < 1) { duplicateAlert.style.display = 'none'; return; }
      var genus = contributeGenus ? contributeGenus.value : ((window._generaData && window._generaData[0]) ? window._generaData[0].name : '');
      var currentType = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
      currentType = currentType ? currentType.value : 'species';
      var dup = window.findContributeDuplicate(window.buildContributeFullName(genus, currentType, this.value.trim()), genus);
      var msgEl = duplicateAlert.querySelector('.text-sm.text-muted');
      // the heading and the link follow what was found: 「もう登録」 only for the same name, and the link opens that page
      var headEl = duplicateAlert.querySelector('[data-i18n="duplicate_found"]');
      var linkEl = duplicateAlert.querySelector('a[data-nav="cultivar"]');
      if (headEl) headEl.textContent = dup.exact ? (t('duplicate_found') || 'この品種は既に登録されています') : '似た名前があります';
      if (linkEl) {
        var target = dup.exact || (dup.near && dup.near[0]) || '';
        if (target) linkEl.setAttribute('data-key', target); else linkEl.removeAttribute('data-key');
        linkEl.textContent = dup.exact ? (t('go_to_page') || '品種ページへ移動 →') : '「' + target.replace(' [Seedling]', '') + '」のページを見る →';
      }
      if (dup.exact) {
        duplicateAlert.style.display = 'block';
        duplicateAlert.setAttribute('data-kind', 'exact');
        if (msgEl) msgEl.textContent = '「' + dup.exact.replace(' [Seedling]', '') + '」は既に登録済みです。写真や記録はその品種のページから足せます。';
      } else if (dup.near.length) {
        duplicateAlert.style.display = 'block';
        duplicateAlert.setAttribute('data-kind', 'near');
        if (msgEl) msgEl.textContent = dup.near.map(function(n) { return '「' + n.replace(' [Seedling]', '') + '」'; }).join('') + ' が収録されています。打ち間違いでなければ、このまま続けられます。';
      } else {
        duplicateAlert.style.display = 'none';
        duplicateAlert.removeAttribute('data-kind');
      }
    });
  }

  // Submit handler
  if (submitBtn) {
    submitBtn.addEventListener('click', function(e) {
      e.preventDefault();
      var genus = contributeGenus ? contributeGenus.value : '';
      var name = contributeName ? contributeName.value.trim() : '';
      var type = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
      type = type ? type.value : 'species';
      var desc = contributeDesc ? contributeDesc.value.trim() : '';

      // Clear previous validation states
      clearAllFieldErrors(document.getElementById('page-contribute'));
      // Validation
      var hasError = false;
      if (!genus) {
        showFieldError(contributeGenus, t('error_genus_required'));
        if (!hasError && contributeGenus) { contributeGenus.focus(); hasError = true; }
      }
      if (!name) {
        var nbTarget = (window.nameBuilderPrimaryField && window.nameBuilderPrimaryField(type)) || contributeName;
        showFieldError(nbTarget, t('error_name_required'));
        if (!hasError && nbTarget) { nbTarget.focus(); hasError = true; }
      }
      // 原種 + Clone is a numbered individual of its species (owner, 12-01): the species epithet says which species
      // page it hangs off, so it is needed here (a plant whose species is not known is 不明 + Clone)
      var spClone = !editMode && type === 'clone' && !!(window.aoKindChoice && window.aoKindChoice().parentage === 'species');
      var spEpEl = document.getElementById('nb-epithet');
      var spEpithet = spEpEl ? String(spEpEl.value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '') : '';
      if (spClone && name && !spEpithet) {
        showFieldError(spEpEl || contributeName, currentLang === 'en' ? 'Enter the species epithet. If the species is not known, choose 「Unknown」 in question 1.' : '種小名を入れてください。種がわからない株は、1 の質問で「不明」を選んでください');
        if (!hasError && spEpEl) { spEpEl.focus(); hasError = true; }
      }
      if (!hasError && (type === 'species' || type === 'clone' || type === 'hybrid')) {
        var yp = aoYearProblem(AO_YEAR_FIELDS['sf-' + type]);
        if (yp) {
          if (window.aoCstep && window.aoCstep.now() !== 2) window.aoCstep.go(2, true);
          showFieldError(yp.el, yp.msg); yp.el.focus(); hasError = true;
        }
      }
      if (hasError) return;

      // Login required — the sheet saves the draft first, so nothing typed is lost
      if (!window._currentUser) {
        if (window.requireLogin) window.requireLogin({ a: 'contribute', path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute' });
        else showToast('投稿するにはログインが必要です', true);
        return;
      }
      if (window.aoNameGate && window.aoNameGate()) return;   // the name the site shows, chosen first (11-28)
      // 名前なし: the number comes from the database first (11-29)
      var _nl = window.spNamelessState ? window.spNamelessState() : null;
      if (_nl && _nl.on && !_nl.num) {
        if (window.spNamelessClaim) window.spNamelessClaim();
        showToast(currentLang === 'en' ? 'Getting the number. Press again in a moment.' : '番号を取っています。少し待ってから、もう一度押してください', true);
        return;
      }
      // 教えてほしい株: what is asked, read before the form is reset
      var _askSel = window.spAskFormValue ? window.spAskFormValue() : null;
      if (_askSel && _askSel.error) { showToast(_askSel.error, true); return; }

      // Build the full name with the shared builder (the review step shows exactly this)
      var fullName = window.buildContributeFullName(genus, type, name);
      name = name.replace(/^'+|'+$/g, '');

      // Check duplicate (skip in edit mode unless name changed to a *different* existing one): names and aliases, normalized
      if (!editMode && (cultivarData[fullName] || window.findContributeDuplicate(fullName, genus).exact)) { showToast(t('error_duplicate'), true); return; }
      if (editMode) {
        // Normalize both names for comparison (strip quotes/whitespace differences)
        var normFull = fullName.replace(/'+/g, "'").trim();
        var normKey = (editCultivarKey || '').replace(/'+/g, "'").trim();
        if (normFull !== normKey && cultivarData[fullName]) { showToast(t('error_duplicate'), true); return; }
      }

      // ---- Build structured data from form fields ----
      function buildStructuredFromForm(type) {
        var s = { origin_type: type };
        var f = getActiveFormula(type);
        if (type === 'species') {
          var v;
          s.species_subcategory = getSelectedSubcategory();
          v = document.getElementById('sf-author-name'); if (v) s.author_name = v.value.trim();
          v = document.getElementById('sf-publication-year'); if (v && v.value) s.publication_year = parseInt(v.value, 10) || null;
          v = document.getElementById('sf-collector'); if (v) s.collector = v.value.trim();
          v = document.getElementById('sf-collection-year'); if (v && v.value) s.collection_year = parseInt(v.value, 10) || null;
          v = document.getElementById('sf-type-locality'); if (v) s.type_locality = v.value.trim();
          v = document.getElementById('sf-known-habitats'); if (v) s.known_habitats = v.value.trim();
        } else if (type === 'clone') {
          var v;
          v = document.getElementById('sf-clone-namer'); if (v) s.namer = v.value.trim();
          v = document.getElementById('sf-clone-naming-year'); if (v && v.value) s.naming_year = parseInt(v.value, 10) || null;
          if (f.a && f.b) {
            var pA = f.a.value.trim(), pB = f.b.value.trim();
            if (pA && pB) s.formula = { parentA: pA, parentB: pB };
          }
        } else if (type === 'hybrid') {
          var v;
          v = document.getElementById('sf-hybrid-breeder'); if (v) s.breeder = v.value.trim();
          v = document.getElementById('sf-hybrid-naming-year'); if (v && v.value) s.naming_year = parseInt(v.value, 10) || null;
          if (f.a && f.b) {
            var pA = f.a.value.trim(), pB = f.b.value.trim();
            if (pA && pB) s.formula = { parentA: pA, parentB: pB };
          }
          // no blank cross: the parents, or what the person knows about them (board 17 T215)
          var fu = document.getElementById('hybrid-formula-unknown'), fc = document.getElementById('hybrid-formula-complex');
          if (!s.formula && fc && fc.checked) s.formula_status = 'complex';
          else if (!s.formula && fu && fu.checked) s.formula_status = 'unknown';
        } else if (type === 'seedling') {
          var v;
          v = document.getElementById('creator-name-input'); if (v) s.breeder = v.value.trim();
          v = document.getElementById('sf-sowing-date'); if (v) s.sowing_date = v.value;
          if (f.a && f.b) {
            var pA = f.a.value.trim(), pB = f.b.value.trim();
            if (pA && pB) s.formula = { parentA: pA, parentB: pB };
          }
        }
        // 補足欄 (shared)
        s.notes = desc;
        // 引用リンク (shared)
        if (contributeSources.length > 0) {
          s.citation_links = contributeSources.map(function(url) { return { url: url }; });
        }
        return s;
      }

      // Generate auto body text from structured fields (for backward compat)
      function generateBodyFromStructured(s) {
        var parts = [];
        if (s.origin_type === 'species') {
          if (s.species_subcategory && s.species_subcategory !== 'species') {
            var subLabels = { sp: 'sp.', ssp: 'ssp.', cf: 'cf.', aff: 'aff.' };
            parts.push('分類: ' + (subLabels[s.species_subcategory] || s.species_subcategory));
          }
          // Origin sentence (same shape as the database-generated species records)
          var sent = [];
          if (s.author_name) sent.push((s.publication_year ? s.publication_year + ' 年、' : '') + s.author_name + ' が記載した');
          if (s.type_locality) sent.push('タイプ産地は ' + s.type_locality);
          if (s.collector) sent.push('採集者は ' + s.collector + (s.collection_year ? '（' + s.collection_year + ' 年採集）' : ''));
          if (s.known_habitats) sent.push('分布は ' + s.known_habitats);
          if (sent.length) parts.push(sent.join('。') + '。');
        } else if (s.origin_type === 'clone') {
          if (s.namer) parts.push('名付けた人物: ' + s.namer + (s.naming_year ? ' (' + s.naming_year + ')' : ''));
        } else if (s.origin_type === 'hybrid') {
          if (s.breeder) parts.push('作出者: ' + s.breeder + (s.naming_year ? ' (' + s.naming_year + ')' : ''));
        } else if (s.origin_type === 'seedling') {
          if (s.breeder) parts.push('作出者: ' + s.breeder);
          if (s.sowing_date) parts.push('播種日: ' + s.sowing_date);
        }
        if (s.formula) parts.push('交配式: ' + s.formula.parentA + ' × ' + s.formula.parentB);
        if (s.notes) parts.push(s.notes);
        return parts.join('. ') || '';
      }

      // Hybrid parents: both parents, or what the person knows about them (親が不明 / 複合交配). 不明 ticks 親が不明
      // by itself, so it must pass here too (11-27: it stopped at this last button)
      var structured = buildStructuredFromForm(type);
      if (type === 'hybrid' && !structured.formula && !structured.formula_status && !(window.aoQuickPost && window.aoQuickPost())) {
        var hf = getActiveFormula('hybrid');
        showFieldError(hf.a, '親を 2 つ入れるか、「親が不明」「複合交配」のどちらかを選んでください');
        if (hf.a) hf.a.focus();
        return;
      }

      // ---- EDIT MODE: update existing record ----
      if (editMode && editCultivarKey) {
        var existingData = cultivarData[editCultivarKey];
        if (!existingData) { showToast('品種データが見つかりません', true); return; }

        // Update structured data in first non-formula origin
        var updatedSources = contributeSources.map(function(url) { return { icon: '\u{1F310}', text: url }; });
        var autoBody = generateBodyFromStructured(structured);
        var foundOrigin = false;
        var updatedOrigins = (existingData.origins || []).map(function(o) {
          if (o._type === 'formula') return o;
          if (!foundOrigin) {
            foundOrigin = true;
            // the body is someone's words (BOARD 10-08): editing changes the fields, never the text or who wrote it.
            // Only a body the site generated from the fields (body_generated), or an empty one, follows the new fields.
            var regen = o.body_generated || !String(o.body || '').trim();
            var updatedOrigin = Object.assign({}, o, {
              body: regen ? (autoBody || o.body || '') : o.body,
              structured: structured,
              sources: updatedSources.length > 0 ? updatedSources : o.sources
            });
            return updatedOrigin;
          }
          return o;
        });
        // If no non-formula origin existed, add one
        if (!foundOrigin) {
          updatedOrigins.unshift({
            trust: type === 'seedling' ? 50 : 30, trustClass: type === 'seedling' ? 'trust--mid' : 'trust--low',
            body: autoBody,
            structured: structured,
            source_type: 'manual',
            sources: updatedSources,
            author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
            votes: { agree: 0, disagree: 0 }
          });
        }

        // Update formula (backward compat: keep data.formula for buildFormulaHtml)
        var updatedFormula = existingData.formula || null;
        if (structured.formula) {
          updatedFormula = Object.assign({}, updatedFormula || {}, structured.formula);
        }
        // Update creator name for seedlings
        if (type === 'seedling' && structured.breeder) {
          if (!updatedFormula) updatedFormula = {};
          updatedFormula.creatorName = structured.breeder || null;
        }

        // Disable submit button
        submitBtn.disabled = true;
        submitBtn.style.opacity = '0.5';

        var sbClient = window._supabaseClient;
        var nameChanged = fullName !== editCultivarKey;
        var isSeedlingEdit = type === 'seedling';

        // --- Upload parent photos if changed (seedlings) ---
        var editParentPhotoPromise;
        if (isSeedlingEdit && sbClient && (motherPhotoFile || fatherPhotoFile)) {
          var uploadParentPhoto = function(file, role) {
            if (!file) return Promise.resolve(null);
            return window.compressImage(file).then(function(compressed) {
              var kind = window.photoKind(compressed);
              // a 非公開 seedling's parent photos go to the owner's private folder (12-13)
              var _ed = (typeof cultivarData !== 'undefined') && cultivarData[editCultivarKey];
              var to = parentPhotoTarget(fullName, role, kind.ext, !!(_ed && _ed._isPrivate));
              return sbClient.storage.from(to.bucket).upload(to.path, compressed, { contentType: kind.type, upsert: false }).then(function(res) {
                if (res.error) { console.warn('Parent photo upload error:', res.error); return null; }
                return to.stored;
              });
            });
          };
          editParentPhotoPromise = Promise.all([
            uploadParentPhoto(motherPhotoFile, 'mother'),
            uploadParentPhoto(fatherPhotoFile, 'father')
          ]).then(function(paths) {
            if (!updatedFormula) updatedFormula = {};
            if (paths[0]) updatedFormula.motherPhoto = paths[0];
            if (paths[1]) updatedFormula.fatherPhoto = paths[1];
          }).catch(function(err) {
            console.warn('Parent photo upload failed:', err);
            showToast(t('toast_parent_photo_failed'), true);
          });
        } else {
          editParentPhotoPromise = Promise.resolve();
        }

        // --- Upload gallery images if added ---
        var editGalleryFiles = typeof window.getContributeFiles === 'function' ? window.getContributeFiles() : [];
        var editGalleryCaptions = typeof window.getContributeCaptions === 'function' ? window.getContributeCaptions() : [];
        var editGalleryLinkUrls = typeof window.getContributeLinkUrls === 'function' ? window.getContributeLinkUrls() : [];
        var editGalleryName = fullName.replace(' [Seedling]', '');

        editParentPhotoPromise.then(function() {
          // Build DB origins (include formula entry)
          var dbOrigins = updatedOrigins.filter(function(o) { return o._type !== 'formula'; });
          if (updatedFormula) {
            dbOrigins.push({ _type: 'formula', formula: updatedFormula });
          }

          // Update in Supabase
          var updatePromise;

          if (sbClient && window._currentUser) {
            var rpcParams = {
              p_cultivar_name: editCultivarKey,
              p_new_cultivar_name: nameChanged ? fullName : null,
              p_new_genus: nameChanged ? genus : null,
              p_new_type: type,
              p_origins: dbOrigins
            };
            updatePromise = sbClient.rpc('update_with_edit_key_hash', rpcParams).then(function(res) {
              if (res.error) throw new Error(res.error.message);
              var result = res.data;
              if (result && !result.success) throw new Error(result.error || 'Update failed');
              // the photos, individuals and the old name moved with it in the database (11-29); the page's copy follows
              if (nameChanged && window.spAskAfterRename) window.spAskAfterRename(editCultivarKey, fullName, existingData);
              if (_askSel && window.spAskSave) return window.spAskSave(existingData._id, _askSel);
            });
          } else if (sbClient) {
            submitBtn.disabled = false;
            submitBtn.style.opacity = '';
            showToast('編集するにはログインが必要です', true);
            return;
          } else {
            updatePromise = Promise.resolve();
          }

          return updatePromise.then(function() {
            // Upload gallery images if any (use same uploadGalleryImage as new registration)
            if (editGalleryFiles.length > 0 && typeof window.uploadGalleryImage === 'function') {
              var existingDbCount = document.querySelectorAll('#contribute-preview .upload-preview__item[data-image-id]').length;
              return Promise.all(editGalleryFiles.map(function(file, fi) {
                return window.uploadGalleryImage(file, editGalleryName, editGalleryCaptions[fi] || '', editGalleryLinkUrls[fi] || '', existingDbCount + fi).catch(function(err) {
                  console.warn('Gallery image upload failed:', file.name, err);
                  return null;
                });
              }));
            }
            return Promise.resolve([]);
          });
        }).then(function() {
          // Update local data
          if (nameChanged) {
            // Move data to new key
            cultivarData[fullName] = existingData;
            delete cultivarData[editCultivarKey];
            existingData._type = type;
            // Update the cultivar row in the genus list
            var oldRow = findByDataKey('.cultivar-row__name', editCultivarKey);
            if (oldRow) {
              oldRow.setAttribute('data-key', fullName);
              var displayName = fullName.replace(' [Seedling]', '');
              oldRow.textContent = displayName;
            }
          }
          existingData.origins = updatedOrigins;
          if (updatedFormula) existingData.formula = updatedFormula;
          // a parent photo that was replaced or taken off: its file goes too
          if (editParentPhotosBefore && window.aoRemoveParentPhotos) {
            var _gone = ['mother', 'father'].map(function(r) {
              var was = editParentPhotosBefore[r], now = updatedFormula ? updatedFormula[r + 'Photo'] : null;
              return was && was !== now ? was : null;
            }).filter(Boolean);
            if (_gone.length) window.aoRemoveParentPhotos(_gone);
          }
          // Update derived local fields
          if (updatedFormula && updatedFormula.creatorName) {
            existingData._creatorName = updatedFormula.creatorName;
          } else {
            existingData._creatorName = null;
          }

          // Navigate back to cultivar detail
          var navKey = nameChanged ? fullName : editCultivarKey;
          var fakeRow = document.createElement('div');
          fakeRow.innerHTML = '<span class="badge badge--' + type + '"></span>';
          if (type === 'species') fakeRow.innerHTML = '<span class="badge badge--species"></span>';
          updateCultivarDetail(navKey, fakeRow);
          navigateTo('cultivar', { cultivar: navKey, _skipUpdate: true }, true);

          // Exit edit mode and reset
          window.exitEditMode();
          submitBtn.disabled = false;
          submitBtn.style.opacity = '';
          motherPhotoFile = null; fatherPhotoFile = null;
          showToast(t('toast_updated'));
        }).catch(function(err) {
          submitBtn.disabled = false;
          submitBtn.style.opacity = '';
          showToast('更新エラー: ' + (err.message || err), true);
        });
        return; // Don't continue to new registration logic
      }

      // Build data entry with structured fields
      var newEntry = { origins: [] };
      var isSeedling = type === 'seedling';
      newEntry._type = type;
      // 原種 / Hybrid / 不明 is kept as a tag on Hybrid and Clone rows (11-25)
      var kindTags = window.aoKindTags ? window.aoKindTags(type) : [];
      if (kindTags.length) newEntry._tags = kindTags;
      // 写真と名前だけ (11-27): kept as a tag so the people who check new names can find it
      if (window.aoQuickPost && window.aoQuickPost()) newEntry._tags = (newEntry._tags || []).concat(['quick_post']);
      // 親が不明 / 複合交配 is a fact about the row (the record gate reads formula_status), not only a word in the origin
      if (type === 'hybrid' && structured.formula_status) newEntry._formulaStatus = structured.formula_status;
      var autoBody = generateBodyFromStructured(structured);
      // Check if structured has any meaningful content
      var hasStructuredContent = autoBody || structured.notes || (structured.formula && structured.formula.parentA);
      // the person's own words are the body, as written; the fields stay in structured (BOARD 10-08)
      var ownWords = String(structured.notes || '').trim();

      if (hasStructuredContent) {
        // User provided structured origin
        var origin = {
          trust: isSeedling ? 50 : 30, trustClass: isSeedling ? 'trust--mid' : 'trust--low',
          body: ownWords || autoBody,
          body_generated: !ownWords,
          provenance: ownWords ? 'contributor' : 'generated',
          // the words are the body; notes would only repeat them
          structured: ownWords ? Object.assign({}, structured, { notes: null }) : structured,
          source_type: 'manual',
          sources: contributeSources.map(function(url) { return { icon: '\u{1F310}', text: url }; }),
          author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
          votes: { agree: 0, disagree: 0 }
        };
        // D: values the AI auto-fill put in, still unchanged at submit, are marked as an AI draft
        if (window._aiAutofillValues) {
          var aiFields = Object.keys(window._aiAutofillValues).filter(function(f) { return String(structured[f] == null ? '' : structured[f]) === String(window._aiAutofillValues[f]); });
          if (aiFields.length) origin.structured = Object.assign({}, origin.structured, { ai_draft_fields: aiFields });
        }
      } else if (!isSeedling && type !== 'species') {
        // nothing written: no record. A Clone gets the AI's own record after posting (由来モデル 11-30);
        // the page shows 「AI 調査中」 meanwhile, not a placeholder record
        var origin = null;
      } else if (type === 'species') {
        // Species with no structured content: create empty manual origin
        var origin = {
          trust: 30, trustClass: 'trust--low',
          body: '',
          structured: structured,
          source_type: 'manual',
          sources: [],
          author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
          votes: { agree: 0, disagree: 0 }
        };
      } else {
        // Seedling with minimal data
        var origin = hasStructuredContent ? null : {
          trust: 50, trustClass: 'trust--mid',
          body: '',
          structured: structured,
          source_type: 'manual',
          sources: [],
          author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
          votes: { agree: 0, disagree: 0 }
        };
      }

      // Formula for backward compat (keep data.formula for buildFormulaHtml)
      if (structured.formula) {
        newEntry.formula = Object.assign({}, structured.formula);
      }
      // Creator name for seedlings (backward compat)
      if (type === 'seedling' && structured.breeder) {
        if (!newEntry.formula) newEntry.formula = {};
        newEntry.formula.creatorName = structured.breeder;
      }
      if (origin) newEntry.origins.push(origin);

      // Disable submit button to prevent double-click
      if (!rateLimit('contribute', 30000)) { showToast(t('rate_limit_submit'), true); return; }
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.5';

      // --- Helper: finish submit (add to UI, navigate, reset form) ---
      function finishSubmit() {
        if (typeof window.clearContributeDraft === 'function') window.clearContributeDraft();
        try { localStorage.setItem('ao-posted', '1'); } catch (e) {}
        if (typeof window.offerInstall === 'function') setTimeout(window.offerInstall, 4000);
        // Store user info for poster name display
        if (window._currentUser) {
          newEntry._userId = window._currentUser.id;
          newEntry._posterName = (window._profileCache && window._profileCache[window._currentUser.id]) || '名前未設定';
          newEntry._type = type;
        }
        cultivarData[fullName] = newEntry;

        // Add to data store and re-render genus page
        var slug = genus.toLowerCase();
        if (!_genusItems[slug]) _genusItems[slug] = [];
        _genusItems[slug].push({ fullName: fullName, entry: newEntry, meta: { genus: genus, type: type, created_at: new Date().toISOString(), user_id: newEntry._userId || null, id: newEntry._id || null } });
        var genusEl = document.getElementById('genus-' + slug);
        if (genusEl) {
          paginateGenus(genusEl, 1);
          // Update genus card count
          var genusCards = document.querySelectorAll('.genus-card');
          genusCards.forEach(function(card) {
            var g = card.getAttribute('data-genus');
            if (g === slug) {
              var countEl = card.querySelector('.genus-card__count');
              if (countEl) {
                var total = (_genusItems[slug] || []).filter(function(it) { return it.meta.type !== 'seedling'; }).length;
                countEl.textContent = total + (currentLang === 'en' ? ' Cultivars' : ' 品種');
              }
            }
          });
        }

        // Navigate to new cultivar detail
        var fakeRow = document.createElement('div');
        fakeRow.innerHTML = '<span class="badge badge--' + type + '"></span>';
        if (type === 'species') fakeRow.innerHTML = '<span class="badge badge--species"></span>';
        // The entry's page shows a one-time share band for what was just recorded
        try { sessionStorage.setItem('just_recorded', fullName); } catch (e) {}
        updateCultivarDetail(fullName, fakeRow);
        navigateTo('cultivar', { cultivar: fullName, _skipUpdate: true }, true);

        // Reset form
        if (window.spAskReset) window.spAskReset(true);
        if (contributeName) contributeName.value = '';
        if (contributeDesc) contributeDesc.value = '';
        if (contributeGenus) contributeGenus.selectedIndex = 0;
        var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
        if (speciesRadio) { speciesRadio.checked = true; speciesRadio.dispatchEvent(new Event('change')); }
        if (formulaParentA) formulaParentA.value = '';
        if (formulaParentB) formulaParentB.value = '';
        if (hybridFormulaA) hybridFormulaA.value = '';
        if (hybridFormulaB) hybridFormulaB.value = '';
        if (seedlingFormulaA) seedlingFormulaA.value = '';
        if (seedlingFormulaB) seedlingFormulaB.value = '';
        ['sf-author-name','sf-publication-year','sf-collector','sf-collection-year','sf-type-locality','sf-known-habitats',
         'sf-clone-namer','sf-clone-naming-year','sf-hybrid-breeder','sf-hybrid-naming-year','sf-sowing-date'].forEach(function(id) {
          var el = document.getElementById(id); if (el) el.value = '';
        });
        if (contributeSourceInput) contributeSourceInput.value = '';
        contributeSources = [];
        renderContributeSources();
        if (duplicateAlert) duplicateAlert.style.display = 'none';
        window._aiAutofillUsed = false;
        if (typeof window.resetContributeImages === 'function') window.resetContributeImages();
        motherPhotoFile = null; fatherPhotoFile = null;
        ['mother', 'father'].forEach(function(p) {
          var inp = document.getElementById(p + '-photo-input');
          var prev = document.getElementById(p + '-preview');
          var area = document.getElementById(p + '-upload');
          if (inp) inp.value = '';
          if (prev) prev.innerHTML = '';
          if (area) area.style.display = '';
        });
        var parentPhotosSection = document.getElementById('parent-photos-section');
        if (parentPhotosSection) parentPhotosSection.style.display = 'none';
        submitBtn.disabled = false;
        submitBtn.style.opacity = '';
        showToast(t('submit_success'));
        trackEvent('contribute_cultivar', { cultivar_name: fullName, type: type });
      }

      function handleSubmitError(msg) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '';
        showToast(msg, true);
      }

      // --- Upload parent photos first (seedlings), then save to DB ---
      var photoUploadPromise;
      var sbClient = window._supabaseClient;
      // 12-20 the new look (plants.js aoSeedParents): a parent photo set in its frame goes up framed, and a parent
      // linked from your own plants sends that plant's photo (or none) in place of a photo chosen by hand
      var seedParents = window.aoSeedParents || null;
      if (isSeedling && sbClient && (motherPhotoFile || fatherPhotoFile || (seedParents && seedParents.any()))) {
        var uploadParentPhoto = function(file, role) {
          // a 非公開 seedling's parent photos go to the owner's private folder (12-13; before, the public bucket)
          var _pv = document.getElementById('seedling-private');
          var swap = seedParents ? seedParents.photo(role, file, !!(_pv && _pv.checked)) : undefined;
          return Promise.resolve(swap === undefined ? file : swap).then(function(f) {
            if (!f) return null;
            return window.compressImage(f).then(function(compressed) {
              var kind = window.photoKind(compressed);
              var to = parentPhotoTarget(fullName, role, kind.ext, !!(_pv && _pv.checked));
              return sbClient.storage.from(to.bucket).upload(to.path, compressed, { contentType: kind.type, upsert: false }).then(function(res) {
                if (res.error) { console.warn('Parent photo upload error:', res.error); return null; }
                return to.stored;
              });
            });
          });
        };
        photoUploadPromise = Promise.all([
          uploadParentPhoto(motherPhotoFile, 'mother'),
          uploadParentPhoto(fatherPhotoFile, 'father')
        ]).then(function(paths) {
          if (paths[0] || paths[1]) {
            if (!newEntry.formula) newEntry.formula = {};
            if (paths[0]) newEntry.formula.motherPhoto = paths[0];
            if (paths[1]) newEntry.formula.fatherPhoto = paths[1];
          }
        }).catch(function(err) {
          console.warn('Parent photo upload failed:', err);
          showToast(t('toast_parent_photo_failed'), true);
        });
      } else {
        photoUploadPromise = Promise.resolve();
      }

      // Grab gallery files before any async operations
      var galleryFiles = typeof window.getContributeFiles === 'function' ? window.getContributeFiles() : [];
      var galleryCaptions = typeof window.getContributeCaptions === 'function' ? window.getContributeCaptions() : [];
      var galleryLinkUrls = typeof window.getContributeLinkUrls === 'function' ? window.getContributeLinkUrls() : [];
      // Gallery uses display name (without [Seedling]) to match h1 and detail page
      var galleryName = fullName.replace(' [Seedling]', '');
      // the step form (phones): the photos go up through the photo sheet once the name is recorded, so they get its
      // frame, date and own-photo check like every other photo (owner, 12-01). Its 一言 starts with what was written
      var _cp = document.getElementById('page-contribute');
      var photosViaSheet = galleryFiles.length > 0 && typeof window.openPhotoSheet === 'function' && !!_cp && _cp.classList.contains('contribute--stepped');

      // After parent photos are ready, save to DB, upload gallery images, then update UI
      photoUploadPromise.then(function() {
        var _privEl = document.getElementById('seedling-private');
        var baseMeta = (newEntry._tags || newEntry._formulaStatus) ? Object.assign({}, newEntry._tags ? { tags: newEntry._tags } : {}, newEntry._formulaStatus ? { formula_status: newEntry._formulaStatus } : {}) : null;
        if (!spClone) return addUserCultivar(fullName, newEntry, { genus: genus, type: type, is_private: type === 'seedling' && _privEl ? !!_privEl.checked : false, meta: baseMeta });
        // 原種 + Clone: saved as a numbered individual linked to its species (owner, 12-01). The species page is found,
        // or made first with the name only; everything the person wrote stays on the individual's own entry
        return window.aoSpeciesFor(genus, spEpithet).then(function(sp) {
          var code = (fullName.match(/'([^']+)'$/) || [])[1];
          var renamed = code ? sp.name + " '" + code + "'" : fullName;
          if (renamed !== fullName && sp.name.toLowerCase() !== (genus + ' ' + spEpithet).toLowerCase()) {
            // the epithet was another name of a species already here: the individual goes under the species' own name
            if (cultivarData[renamed]) throw new Error(t('error_duplicate'));
            fullName = renamed; galleryName = renamed;
          }
          newEntry._selectedFrom = sp.id;
          newEntry._tags = (newEntry._tags || []).filter(function(x) { return x !== 'individual'; }).concat(['individual']);
          return addUserCultivar(fullName, newEntry, { genus: genus, type: 'clone', is_private: false,
            meta: Object.assign({}, baseMeta || {}, { selected_from_id: sp.id, tags: newEntry._tags }) });
        });
      }).then(function(rpcResult) {
        // 名前なし: the number is used now; 教えてほしい株: the question goes on the new row (11-29)
        if (window.spNamelessUsed) window.spNamelessUsed(fullName);
        var newId = rpcResult && rpcResult.id;
        if (newId) newEntry._id = newEntry._id || newId;
        if (newId && _askSel && _askSel.topics && window.spAskSave) return window.spAskSave(newId, _askSel, fullName);
      }).then(function() {
        // 個人の株ページ (12-19, plants.js; admin only): a seedling whose parents were chosen from the person's plants gets
        // its own plant page, linked to them, before its photos are asked for (they then go to that page)
        if (isSeedling && newEntry._id && window.aoPlants && window.aoPlants.afterSeedling) {
          var _pvS = document.getElementById('seedling-private');
          return window.aoPlants.afterSeedling(newEntry._id, fullName, !!(_pvS && _pvS.checked));
        }
      }).then(function() {
        // Upload gallery images after DB record exists
        if (galleryFiles.length > 0 && !photosViaSheet && typeof window.uploadGalleryImage === 'function') {
          return Promise.all(galleryFiles.map(function(file, fi) {
            return window.uploadGalleryImage(file, galleryName, galleryCaptions[fi] || '', galleryLinkUrls[fi] || '', fi).catch(function(err) {
              console.warn('Gallery image upload failed:', file.name, err);
              return null;
            });
          }));
        }
      }).then(function() {
        try {
          finishSubmit();
        } catch (finishErr) {
          console.error('finishSubmit error:', finishErr);
          showToast(t('toast_submit_error'), true);
        }
        if (photosViaSheet) {
          var note = galleryCaptions.filter(function(c) { return c && c !== 'Clone'; }).join(' · ');
          setTimeout(function() {
            window.openPhotoSheet(galleryName, galleryFiles);
            var capEl = document.getElementById('photo-sheet-caption');
            if (capEl && note && !capEl.value) capEl.value = note.slice(0, 200);
          }, 700);
        }
        if (typeof window.loadCultivarThumbnails === 'function') {
          setTimeout(window.loadCultivarThumbnails, 500);
        }
      }).catch(function(err) {
        console.error('Submit error details:', err);
        var msg = err.message || String(err);
        if (msg.indexOf('Seedling quota exceeded') !== -1) {
          handleSubmitError('無料の実生の記録枠を使い切りました。会員の受付を始めたらお知らせします');
          showPaywallModal('contribute_quota');
        } else {
          handleSubmitError('エラー: ' + msg);
        }
      });
    });
  }
})();

// ========================================
// ADD ORIGIN INLINE FORM (Cultivar detail page)
// ========================================
(function() {
  var originForm = document.getElementById('add-origin-form');
  var submitOriginBtn = originForm ? originForm.querySelector('.btn--primary') : null;
  var cancelOriginBtn = document.getElementById('btn-cancel-origin');
  var originSources = [];

  // Source add button in origin form
  var sourceAddBtn = originForm ? originForm.querySelector('.btn--secondary') : null;
  var sourceInput = originForm ? originForm.querySelector('input[type="url"]') : null;

  if (sourceAddBtn && sourceInput) {
    sourceAddBtn.addEventListener('click', function(e) {
      e.preventDefault();
      var url = sourceInput.value.trim();
      if (!url) return;
      if (!/^https?:\/\/.+/i.test(url)) { showToast(t('toast_url_invalid'), true); return; }
      originSources.push(url);
      sourceInput.value = '';
      // Visual feedback - show added sources
      var hint = sourceAddBtn.parentElement.nextElementSibling;
      if (!hint || !hint.classList.contains('origin-source-list')) {
        hint = document.createElement('div');
        hint.className = 'origin-source-list';
        sourceAddBtn.parentElement.after(hint);
      }
      hint.innerHTML = '';
      originSources.forEach(function(u, i) {
        hint.innerHTML += '<div class="text-sm mt-xs">' + escHtml(u) + ' <span class="cursor-pointer text-dark" data-remove-origin-src="' + i + '">&times;</span></div>';
      });
    });
  }

  // Remove source in origin form
  if (originForm) {
    originForm.addEventListener('click', function(e) {
      var rm = e.target.getAttribute('data-remove-origin-src');
      if (rm !== null) {
        originSources.splice(parseInt(rm, 10), 1);
        var list = originForm.querySelector('.origin-source-list');
        if (list) {
          list.innerHTML = '';
          originSources.forEach(function(u, i) {
            list.innerHTML += '<div class="text-sm mt-xs">' + escHtml(u) + ' <span class="cursor-pointer text-dark" data-remove-origin-src="' + i + '">&times;</span></div>';
          });
        }
      }
    });
  }

  // --- origin payload
  // one 由来の説 as the 図鑑 form has always built it (12-21: the plant form's 由来 block sends the same, plants.js).
  // o: { body, bodyGenerated, structured, sources: [url] }; who: { id, name }
  function originPayload(o, who, day) {
    return {
      trust: 25, trustClass: 'trust--low',
      body: o.body,
      body_generated: !!o.bodyGenerated,
      structured: o.structured,
      source_type: 'manual',
      sources: (o.sources || []).map(function(url) { return { icon: '\u{1F310}', text: url }; }),
      author: { isAI: false, name: who.name || 'User', user_id: who.id, date: day },
      votes: { agree: 0, disagree: 0 }
    };
  }
  // --- end origin payload
  // saves one 由来の説 for a name (append_origin; the server's 30 per hour and can_add_to_entry apply) and puts it in
  // the page's list. → Promise of { origin, ip }; rejects when it was not saved. The caller checks the sign-in, the
  // display name (aoNameGate) and the 15 s limit first
  window.aoSaveOrigin = function(cultivarName, o) {
    var _sb = window._supabaseClient, _me = window._currentUser;
    if (!_sb || !_me) return Promise.reject(new Error('not signed in'));
    var newOrigin = originPayload(o, { id: _me.id, name: window._profileCache && window._profileCache[_me.id] }, new Date().toISOString().slice(0, 10));
    var originToSave = JSON.parse(JSON.stringify(newOrigin));
    return getUserIp().then(function(userIp) {
      return _sb.rpc('append_origin', { p_cultivar_name: cultivarName, p_origin: originToSave, p_ip: userIp }).then(function(r) {
        if (r.error || (r.data && r.data.success === false)) throw (r.error || new Error(r.data.error || 'append_origin failed'));
        if (r.data && r.data.origin_id) newOrigin.id = r.data.origin_id;
        var cData = (typeof cultivarData !== 'undefined' && cultivarData) ? (cultivarData[cultivarName] || cultivarData[cultivarName + ' [Seedling]']) : null;
        if (cData) { if (!Array.isArray(cData.origins)) cData.origins = []; cData.origins.push(newOrigin); }
        return { origin: newOrigin, ip: userIp };
      });
    });
  };

  // Submit origin
  if (submitOriginBtn) {
    submitOriginBtn.addEventListener('click', function(e) {
      e.preventDefault();
      if (!rateLimit('add_origin', 15000)) { showToast(t('rate_limit_wait'), true); return; }
      var desc = document.getElementById('ao-description');
      var descText = desc ? desc.value.trim() : '';

      // Get current cultivar
      var cultivarPage = document.getElementById('page-cultivar');
      var h1 = cultivarPage ? cultivarPage.querySelector('h1') : null;
      var cultivarName = h1 ? h1Key(h1) : '';
      var cData = cultivarData[cultivarName] || cultivarData[cultivarName + ' [Seedling]'];
      if (!cultivarName || !cData) return;
      var cType = cData._type || 'species';
      var aoYp = aoYearProblem(AO_YEAR_FIELDS['ao-' + cType]);
      if (aoYp) {
        var aoDet = aoYp.el.closest('details'); if (aoDet) aoDet.open = true;
        clearAllFieldErrors(document.getElementById('add-origin-form'));
        showFieldError(aoYp.el, aoYp.msg); aoYp.el.focus(); showToast(aoYp.msg, true);
        return;
      }

      // Build structured data from inline form
      var aoStructured = { origin_type: cType, notes: descText };
      if (cType === 'species') {
        var v;
        v = document.getElementById('ao-author-name'); if (v && v.value.trim()) aoStructured.author_name = v.value.trim();
        v = document.getElementById('ao-publication-year'); if (v && v.value) aoStructured.publication_year = parseInt(v.value, 10) || null;
        v = document.getElementById('ao-collector'); if (v && v.value.trim()) aoStructured.collector = v.value.trim();
        v = document.getElementById('ao-collection-year'); if (v && v.value) aoStructured.collection_year = parseInt(v.value, 10) || null;
        v = document.getElementById('ao-type-locality'); if (v && v.value.trim()) aoStructured.type_locality = v.value.trim();
        v = document.getElementById('ao-known-habitats'); if (v && v.value.trim()) aoStructured.known_habitats = v.value.trim();
      } else if (cType === 'clone') {
        var v;
        v = document.getElementById('ao-clone-namer'); if (v && v.value.trim()) aoStructured.namer = v.value.trim();
        v = document.getElementById('ao-clone-naming-year'); if (v && v.value) aoStructured.naming_year = parseInt(v.value, 10) || null;
        var pA = document.getElementById('ao-clone-parentA'), pB = document.getElementById('ao-clone-parentB');
        if (pA && pB && pA.value.trim() && pB.value.trim()) aoStructured.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
      } else if (cType === 'hybrid') {
        var v;
        v = document.getElementById('ao-hybrid-breeder'); if (v && v.value.trim()) aoStructured.breeder = v.value.trim();
        v = document.getElementById('ao-hybrid-naming-year'); if (v && v.value) aoStructured.naming_year = parseInt(v.value, 10) || null;
        var pA = document.getElementById('ao-hybrid-parentA'), pB = document.getElementById('ao-hybrid-parentB');
        if (pA && pB && pA.value.trim() && pB.value.trim()) aoStructured.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
      } else if (cType === 'seedling') {
        var v;
        v = document.getElementById('ao-seedling-breeder'); if (v && v.value.trim()) aoStructured.breeder = v.value.trim();
        v = document.getElementById('ao-sowing-date'); if (v && v.value) aoStructured.sowing_date = v.value;
        var pA = document.getElementById('ao-seedling-parentA'), pB = document.getElementById('ao-seedling-parentB');
        if (pA && pB && pA.value.trim() && pB.value.trim()) aoStructured.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
      }
      if (originSources.length > 0) {
        aoStructured.citation_links = originSources.map(function(url) { return { url: url }; });
      }

      // Auto-generate body for backward compat
      // the person's words are the body as written; without words, one line from the fields (T66 names)
      var bodyParts = [];
      if (aoStructured.author_name) bodyParts.push('記載者: ' + aoStructured.author_name);
      if (aoStructured.collector) bodyParts.push('採集者: ' + aoStructured.collector);
      if (aoStructured.type_locality) bodyParts.push('タイプ産地: ' + aoStructured.type_locality);
      if (aoStructured.breeder || aoStructured.namer) bodyParts.push((aoStructured.breeder ? '作出者: ' : '命名者: ') + (aoStructured.breeder || aoStructured.namer));
      if (aoStructured.formula) bodyParts.push('交配式: ' + aoStructured.formula.parentA + ' × ' + aoStructured.formula.parentB);
      var autoBody = descText || bodyParts.join('. ');
      var aoBodyGenerated = !descText;

      // Require at least some content
      if (!autoBody && !descText) { showToast(t('origin_desc_required'), true); return; }

      var pA = aoStructured.formula ? aoStructured.formula.parentA : '';
      var pB = aoStructured.formula ? aoStructured.formula.parentB : '';

      if (!window._currentUser) { if (window.requireLogin) window.requireLogin({ a: 'record', k: cultivarName }); return; }
      if (window.aoNameGate && window.aoNameGate()) return;
      var _sb = window._supabaseClient;
      if (!_sb) { showToast(t('toast_db_save_failed'), true); return; }

      // Disable submit to prevent double submission
      var _btnText = submitOriginBtn.textContent;
      submitOriginBtn.disabled = true; submitOriginBtn.style.opacity = '0.5'; submitOriginBtn.textContent = '送信中…';
      function done() { submitOriginBtn.disabled = false; submitOriginBtn.style.opacity = ''; submitOriginBtn.textContent = _btnText; }
      function failed(err) {
        done();
        console.error('Failed to save origin to DB:', err);
        _rateLimits.add_origin = 0;   // let 「もう一度」 through at once
        showToast('保存できませんでした。入力は残っています', true, { sticky: true, action: { label: 'もう一度', fn: function() { submitOriginBtn.click(); } } });
      }

      // Persist via RPC first; the page shows the record only once the database has it (aoSaveOrigin puts it in the list)
      window.aoSaveOrigin(cultivarName, { body: autoBody, bodyGenerated: aoBodyGenerated, structured: aoStructured, sources: originSources.slice() }).then(function(saved) {
        // the formula is a second, optional row; a failure there does not undo the record
        if (pA && pB) {
          return _sb.rpc('append_origin', { p_cultivar_name: cultivarName, p_origin: { _type: 'formula', formula: { parentA: pA, parentB: pB } }, p_ip: saved.ip }).then(function(r2) {
            if (r2.error || (r2.data && r2.data.success === false)) console.warn('formula append failed', r2.error || r2.data);
          });
        }
      }).then(function() {
        done();
        if (pA && pB && !cData.formula) cData.formula = { parentA: pA, parentB: pB };
        renderOrigins(cultivarName);

        // a record added by a person is shown as written; the AI does not check it (由来モデル 11-30)

        // Reset form
        if (desc) desc.value = '';
        originSources = [];
        var list = originForm.querySelector('.origin-source-list');
        if (list) list.innerHTML = '';
        ['ao-description','ao-author-name','ao-publication-year','ao-collector','ao-collection-year','ao-type-locality','ao-known-habitats',
         'ao-clone-namer','ao-clone-naming-year','ao-clone-parentA','ao-clone-parentB',
         'ao-hybrid-breeder','ao-hybrid-naming-year','ao-hybrid-parentA','ao-hybrid-parentB',
         'ao-seedling-breeder','ao-sowing-date','ao-seedling-parentA','ao-seedling-parentB'].forEach(function(id) {
          var el = document.getElementById(id); if (el) el.value = '';
        });
        originForm.style.display = 'none';
        var toggle = document.getElementById('add-origin-toggle');
        if (toggle) toggle.style.display = 'block';
        if (window.closeRecordSheet) window.closeRecordSheet();
        var recs = document.getElementById('origins-container') || document.getElementById('add-origin-section');
        if (recs && recs.scrollIntoView) recs.scrollIntoView({ behavior: 'smooth', block: 'start' });
        showToast(t('origin_added'));
        if (typeof gtag === 'function') gtag('event', 'origin_added', { type: cType, with_text: descText ? 1 : 0 });
      }).catch(failed);
    });
  }
})();

// ========================================
// Contribute draft: what was typed survives a login round trip, a reload or a mistap (2026-10-08 app-ux)
// ========================================
(function() {
  var KEY = 'ao-draft:contribute';
  var page = document.getElementById('page-contribute');
  if (!page) return;

  // ---- 12-14: the draft's photos stay on this device (IndexedDB), so going to the camera or another app and
  // coming back to a reloaded page no longer means choosing them again. One record holds the photos of the form
  // ('contribute') and of 原種Clone（ネームド個体） ('named'). It goes with the draft: sent, 消す, or logout
  // (app-core.js aoClearPersonalData deletes the whole store), and is not used after 30 days. ----
  var PDB = 'ao-draft-photos', PSTORE = 'photos', PKEY = 'draft';
  function pdb(mode, fn) {
    return new Promise(function(resolve) {
      if (!window.indexedDB) return resolve(null);
      var req;
      try { req = indexedDB.open(PDB, 1); } catch (e) { return resolve(null); }
      req.onupgradeneeded = function() { try { req.result.createObjectStore(PSTORE); } catch (e) {} };
      req.onerror = req.onblocked = function() { resolve(null); };
      req.onsuccess = function() {
        var db = req.result, out = null;
        try {
          var tx = db.transaction(PSTORE, mode);
          var r = fn(tx.objectStore(PSTORE));
          if (r) r.onsuccess = function() { out = r.result; };
          tx.oncomplete = function() { db.close(); resolve(out === undefined ? null : out); };
          tx.onerror = tx.onabort = function() { try { db.close(); } catch (e) {} resolve(null); };
        } catch (e) { try { db.close(); } catch (e2) {} resolve(null); }
      };
    });
  }
  function namedFiles() { return window.aoNamedPhotos ? window.aoNamedPhotos.get() : []; }
  function formFiles() { return typeof window.getContributeFiles === 'function' ? window.getContributeFiles() : []; }
  // what is in the store, as this page knows it: null until it is read or written once in this page's life
  var stored = null, restoring = false;
  function same(a, b) { return a.length === b.length && a.every(function(x, i) { return x === b[i]; }); }
  function pack(f) { return { blob: f, name: f.name || '', type: f.type || '' }; }
  function unpack(it) {
    if (!it || !it.blob) return null;
    try { return new File([it.blob], it.name || 'photo.jpg', { type: it.type || it.blob.type || 'image/jpeg', lastModified: Date.now() }); }
    catch (e) { return it.blob; }
  }
  function keepPhotos() {
    if (restoring) return;
    var cf = formFiles(), nf = namedFiles();
    // nothing chosen and nothing known about the store: left alone, so a draft's photos are not lost before they
    // are brought back
    if (stored === null && !cf.length && !nf.length) return;
    if (stored && same(stored.cf, cf) && same(stored.nf, nf)) return;
    stored = { cf: cf, nf: nf };
    if (!cf.length && !nf.length) pdb('readwrite', function(st) { return st.delete(PKEY); });
    else pdb('readwrite', function(st) { return st.put({ savedAt: Date.now(), contribute: cf.map(pack), named: nf.map(pack) }, PKEY); });
  }
  function dropPhotos() {
    stored = { cf: [], nf: [] };
    return pdb('readwrite', function(st) { return st.delete(PKEY); });
  }
  function editing() {
    return page.classList.contains('contribute--individual') || page.classList.contains('contribute--edit') ||
      !!document.querySelector('#page-contribute [data-edit-mode="true"]') || (typeof window.isContributeEditMode === 'function' && window.isContributeEditMode());
  }
  // inputs without an id (the two parents of a cross) are keyed by their container and position
  function keyOf(el) {
    if (el.id) return el.id;
    var box = el.parentElement && el.parentElement.closest('[id]');
    if (!box || !page.contains(box)) return '';
    var all = Array.prototype.filter.call(box.querySelectorAll('input, textarea'), function(x) { return !x.id; });
    return '@' + box.id + ':' + all.indexOf(el);
  }
  function byKey(k) {
    if (k.charAt(0) !== '@') return document.getElementById(k);
    var m = k.match(/^@(.+):(\d+)$/); if (!m) return null;
    var box = document.getElementById(m[1]); if (!box) return null;
    return Array.prototype.filter.call(box.querySelectorAll('input, textarea'), function(x) { return !x.id; })[+m[2]] || null;
  }
  function fields() {
    return Array.prototype.filter.call(page.querySelectorAll('input, textarea, select'), function(el) {
      return (el.id || keyOf(el)) && el.type !== 'file' && el.type !== 'hidden' && el.type !== 'password' && el.type !== 'radio' && el.type !== 'checkbox' && el.closest('.contribute-individual') === null && !/^ind-/.test(el.id);
    });
  }
  window.aoPost.real.saveContributeDraft = function(force) {
    if (editing()) return;
    var data = { v: 1, savedAt: Date.now(), fields: {}, radios: {} };
    var any = false;
    fields().forEach(function(el) { if (el.value && el.tagName !== 'SELECT') any = true; data.fields[keyOf(el)] = el.value; });
    // the photos themselves are kept on this device (keepPhotos, 12-14); their number and notes go with the words,
    // so the form can still ask for them where the device could not keep them (11-28)
    var cf = formFiles(), caps = typeof window.getContributeCaptions === 'function' ? window.getContributeCaptions() : [];
    var links = typeof window.getContributeLinkUrls === 'function' ? window.getContributeLinkUrls() : [];
    data.photos = cf.length;
    data.namedPhotos = namedFiles().length;
    if (data.photos) data.photoNotes = cf.map(function(f, i) { return { c: caps[i] || '', l: links[i] || '' }; });
    if (data.photos || data.namedPhotos) any = true;
    page.querySelectorAll('input[type="radio"]:checked').forEach(function(r) { if (r.name) data.radios[r.name] = r.value; });
    page.querySelectorAll('input[type="checkbox"][id]').forEach(function(c) { data.fields[c.id] = c.checked ? '1' : ''; });
    // the rank chip (aff. / cf. / sp. / var. / ssp.) is a button, not a field: kept on its own so it comes back too (11-27)
    var chip = page.querySelector('#species-subcategory .chip.active');
    if (chip && chip.getAttribute('data-subcategory') !== 'species') data.subcat = chip.getAttribute('data-subcategory');
    var ep = document.getElementById('nb-epithet');
    if (ep && ep.getAttribute('data-unpub')) data.unpub = ep.getAttribute('data-unpub');
    try { if (any) localStorage.setItem(KEY, JSON.stringify(data)); else if (force !== true) localStorage.removeItem(KEY); } catch (e) {}
    keepPhotos();
  };
  window.clearContributeDraft = function() { clearTimeout(timer); try { localStorage.removeItem(KEY); } catch (e) {} dropPhotos(); var n = document.getElementById('draft-note'); if (n) n.remove(); };
  window.aoPost.real.restoreContributeDraft = function() {
    if (editing()) return false;
    // every fresh visit to the form brings the draft back (11-27: it used to be once per page load, so leaving the
    // form and coming back left it empty). Stepping back no longer empties the form, and an empty form is the only
    // one a draft is put into
    var data = null;
    try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!data || !data.fields || Date.now() - (data.savedAt || 0) > 30 * 24 * 3600 * 1000) {
      // a draft that is gone or too old takes its photos with it (only when nothing is chosen on screen)
      if (stored === null && !formFiles().length && !namedFiles().length) dropPhotos();
      return false;
    }
    // only into an empty form, so a draft never overwrites what is on screen (the namer of 原種Clone is filled in by
    // the form itself, so it does not count)
    if (fields().some(function(el) { return el.tagName !== 'SELECT' && el.value && el.id !== 'named-namer'; })) return false;
    Object.keys(data.radios || {}).forEach(function(name) {
      var r = page.querySelector('input[type="radio"][name="' + name + '"][value="' + String(data.radios[name]).replace(/"/g, '') + '"]');
      if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    // 原種 + はい: the 原種Clone（ネームド個体） part is put in now, so its fields (named-*) are there to be filled
    if (typeof window.aoNamedSync === 'function') { try { window.aoNamedSync(); } catch (e) {} }
    if (data.subcat) {
      var chip = page.querySelector('#species-subcategory .chip[data-subcategory="' + String(data.subcat).replace(/"/g, '') + '"]');
      if (chip && !chip.classList.contains('active')) chip.click();
    }
    var epu = document.getElementById('nb-epithet');
    if (epu && data.unpub) epu.setAttribute('data-unpub', data.unpub);
    Object.keys(data.fields).forEach(function(id) {
      var el = byKey(id);
      if (!el || !page.contains(el)) return;
      if (el.type === 'checkbox') el.checked = data.fields[id] === '1';
      else if (data.fields[id] !== undefined && data.fields[id] !== '') el.value = data.fields[id];
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
    // a draft with 名前なし ticked gets its number now, so the form shows it (sp. #13), not a blank
    var nlBox = document.getElementById('nb-nameless');
    if (nlBox && nlBox.checked && window.spNamelessClaim) window.spNamelessClaim();
    var d = new Date(data.savedAt), pad = function(n) { return (n < 10 ? '0' : '') + n; };
    var note = document.getElementById('draft-note');
    if (!note) {
      note = document.createElement('p');
      note.id = 'draft-note'; note.className = 'draft-note';
      var form = page.querySelector('form') || page.querySelector('.container') || page;
      form.insertBefore(note, form.firstChild);
    }
    note.innerHTML = '';
    note.appendChild(document.createTextNode('下書きを戻しました · ' + d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' · '));
    var wantPhotos = (data.photos || 0) + (data.namedPhotos || 0);
    var nowPhotos = formFiles().length + namedFiles().length;
    var ph = document.createElement('strong');
    ph.className = 'draft-note__photos';
    var askAgain = function(n) { ph.textContent = '写真' + (n > 1 ? ' ' + n + ' 枚' : '') + 'はもう一度選んでください · '; };
    var clr = document.createElement('button');
    clr.type = 'button'; clr.className = 'draft-note__clear'; clr.textContent = '消す';
    clr.addEventListener('click', function() {
      window.clearContributeDraft();
      fields().forEach(function(el) { if (el.tagName !== 'SELECT') { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); } });
      // the photos of the draft go too
      if (typeof window.resetContributeImages === 'function') window.resetContributeImages();
      if (window.aoNamedPhotos) window.aoNamedPhotos.clear();
    });
    if (wantPhotos && !nowPhotos) {
      note.appendChild(ph);
      note.appendChild(clr);
      // the photos kept on this device come back a moment later; where they cannot, the note asks for them again
      ph.textContent = '写真を戻しています… · ';
      restoring = true;
      pdb('readonly', function(st) { return st.get(PKEY); }).then(function(rec) {
        restoring = false;
        var back = 0, cfIn = [], nfIn = [];
        if (rec && Date.now() - (rec.savedAt || 0) <= 30 * 24 * 3600 * 1000) {
          var cf = (rec.contribute || []).map(unpack).filter(Boolean), nf = (rec.named || []).map(unpack).filter(Boolean);
          if (cf.length && typeof window.setContributeDraftImages === 'function') { var n1 = window.setContributeDraftImages(cf, data.photoNotes || []); cfIn = cf.slice(0, n1); back += n1; }
          if (nf.length && window.aoNamedPhotos) { var n2 = window.aoNamedPhotos.set(nf); nfIn = nf.slice(0, n2); back += n2; }
        }
        // what came back is what the store holds; photos chosen while it was read are written now
        stored = { cf: cfIn, nf: nfIn };
        keepPhotos();
        if (back) ph.textContent = '写真' + (back > 1 ? ' ' + back + ' 枚' : '') + 'も戻しました · ';
        else askAgain(wantPhotos);
        if (typeof gtag === 'function') gtag('event', 'draft_photos_restored', { wanted: wantPhotos, back: back });
      });
    } else note.appendChild(clr);
    return true;
  };
  var timer = null;
  page.addEventListener('input', function() { clearTimeout(timer); timer = setTimeout(window.saveContributeDraft, 400); });
  page.addEventListener('change', function() { clearTimeout(timer); timer = setTimeout(window.saveContributeDraft, 400); });
  page.addEventListener('click', function(e) { if (e.target.closest && e.target.closest('#species-subcategory .chip')) { clearTimeout(timer); timer = setTimeout(window.saveContributeDraft, 400); } });
  // a photo added, removed, moved or replaced (forms.js and named.js say so)
  page.addEventListener('ao:photos', function() { clearTimeout(timer); timer = setTimeout(window.saveContributeDraft, 400); });
  window.addEventListener('pagehide', function() { if (page.style.display !== 'none') window.saveContributeDraft(); });
})();
