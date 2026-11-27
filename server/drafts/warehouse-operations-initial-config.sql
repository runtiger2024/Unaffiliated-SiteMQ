-- Explicit approval candidate; NOT run here. Inserts only NEW warehouse state, no feature_config writes.
-- Price NT$50/original package; V398 original rate snapshot/minimum kg rules remain untouched.
INSERT INTO public.warehouse_operations(kind,key,revision,dto)
VALUES ('CONFIG','current',1,jsonb_build_object(
 'revision',1,'inspectionEnabled',true,'inspectionUnitMoneyCents',5000,
 'inspectionTermsVersion','inspection-20261127-v1',
 'inspectionTerms','逐原始包裹開箱核對外觀、數量及規格並重封；不承諾功能檢驗、真偽、保固或性能。來源尺寸不是最後外箱；每原始包裹只收一次。',
 'quoteEnabled',true,'quoteTtlMs',86400000
));
-- Intentionally no ON CONFLICT overwrite: existing CONFIG requires admin CAS/reasoned new version.
