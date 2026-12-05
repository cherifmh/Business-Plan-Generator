import type { Language } from "./language";
import { normalizeAIError, type AIErrorCode, type AIProviderId } from "@/lib/ai/types";

const errors = {
  sdk: ["Impossible de charger Puter.js. Vérifiez votre connexion puis réessayez.", "تعذّر تحميل Puter.js. تحقّق من اتصالك ثم أعد المحاولة."],
  auth: ["Connectez-vous à Puter pour poursuivre.", "سجّل الدخول إلى Puter للمتابعة."],
  popup: ["Autorisez la fenêtre surgissante de connexion à Puter puis réessayez.", "اسمح بفتح نافذة تسجيل الدخول إلى Puter ثم أعد المحاولة."],
  cancel: ["La demande a été annulée.", "أُلغي الطلب."],
  expired: ["La session Puter a expiré. Reconnectez-vous.", "انتهت جلسة Puter. أعد تسجيل الدخول."],
  quota: ["La limite d’utilisation du fournisseur est atteinte.", "تم بلوغ حدّ الاستخدام لدى المزوّد."],
  credits: ["Puter signale des crédits insuffisants pour cette demande. Vérifiez le compte et essayez une variante gratuite différente si elle est disponible.", "أبلغ Puter عن عدم كفاية الرصيد لهذا الطلب. تحقّق من الحساب وجرّب نسخة مجانية أخرى إن توفّرت."],
  plan: ["Le fournisseur signale une restriction de forfait ou de facturation. Vérifiez les conditions du modèle dans votre compte.", "أبلغ المزوّد عن قيد في الاشتراك أو الفوترة. تحقّق من شروط النموذج في حسابك."],
  upstreamRate: ["Le modèle est temporairement limité chez le fournisseur. Réessayez plus tard ou choisissez une autre variante gratuite.", "بلغ النموذج حداً مؤقتاً لدى المزوّد. أعد المحاولة لاحقاً أو اختر نسخة مجانية أخرى."],
  account: ["L’accès est restreint pour ce compte ou cette clé. Vérifiez les autorisations auprès du fournisseur.", "الوصول مقيّد لهذا الحساب أو المفتاح. تحقّق من الصلاحيات لدى المزوّد."],
  parameters: ["Le fournisseur a refusé les paramètres de la requête. Testez le modèle sélectionné dans les paramètres IA.", "رفض المزوّد إعدادات الطلب. اختبر النموذج المحدّد في إعدادات الذكاء الاصطناعي."],
  unavailable: ["Le service du fournisseur est momentanément indisponible. Réessayez plus tard.", "خدمة المزوّد غير متاحة مؤقتاً. أعد المحاولة لاحقاً."],
  model: ["Le modèle sélectionné est indisponible pour cette configuration.", "النموذج المحدّد غير متاح مع هذا الإعداد."],
  key: ["Vérifiez la clé API dans les paramètres IA.", "تحقّق من مفتاح API في إعدادات الذكاء الاصطناعي."],
  timeout: ["Le fournisseur n’a pas répondu dans le délai prévu.", "لم يردّ المزوّد في الأجل المحدّد."],
  empty: ["Le fournisseur n’a retourné aucun texte.", "لم يُرجع المزوّد أي نص."],
  truncated: ["Le fournisseur a interrompu le texte avant la fin.", "توقّف المزوّد قبل إكمال النص."],
  format: ["La réponse du fournisseur est illisible dans le format attendu.", "تعذّر قراءة ردّ المزوّد بالصيغة المطلوبة."],
  validation: ["La proposition contient un écart avec les faits du dossier ou les règles de la rubrique. Votre texte est conservé.", "تتضمّن الصياغة اختلافاً عن معطيات الملف أو ضوابط القسم. حُفظ نصّك."],
  missing: ["Complétez les informations nécessaires à cette rubrique.", "أكمل المعلومات اللازمة لهذا القسم."],
  network: ["La connexion au fournisseur a échoué. Vérifiez votre connexion.", "تعذّر الاتصال بالمزوّد. تحقّق من اتصالك."],
  refusal: ["Le fournisseur a refusé cette demande.", "رفض المزوّد هذا الطلب."],
  changed: ["La configuration a changé. Rouvrez la demande pour vérifier le fournisseur.", "تغيّر الإعداد. افتح الطلب من جديد للتحقّق من المزوّد."],
  consent: ["Autorisez l’envoi depuis la fenêtre de rédaction.", "وافق على الإرسال من نافذة الصياغة."],
  localQuality: ["Pour cette rubrique, privilégiez la rédaction manuelle ou un fournisseur conversationnel. Le petit modèle local peut échouer à suivre les consignes et les contrôles chiffrés.", "لهذا القسم، اختر الصياغة اليدوية أو مزوّداً حوارياً. قد يتعذّر على النموذج المحلي الصغير اتباع التعليمات والضوابط الرقمية."],
  unknown: ["Le fournisseur a renvoyé une erreur non identifiée. Vous pouvez tester sa connexion dans les paramètres IA.", "أرجع المزوّد خطأً غير معروف. يمكنك اختبار اتصاله في إعدادات الذكاء الاصطناعي."],
} as const satisfies Record<AIErrorCode, readonly [string, string]>;

const copy = {
  load: ["Charger Puter.js", "تحميل Puter.js"],
  loading: ["Chargement de Puter.js…", "جارٍ تحميل Puter.js…"],
  signIn: ["Se connecter à Puter", "تسجيل الدخول إلى Puter"],
  signingIn: ["Connexion en cours…", "جارٍ تسجيل الدخول…"],
  signedIn: ["Connecté à Puter", "متصل بـ Puter"],
  loadHelp: ["La connexion à Puter est indépendante de l’autorisation d’envoyer les faits du dossier.", "تسجيل الدخول إلى Puter مستقلّ عن الموافقة على إرسال معطيات الملف."],
  signInCancelled: ["La connexion à Puter a été annulée.", "أُلغي تسجيل الدخول إلى Puter."],
  test: ["Tester la connexion", "اختبار الاتصال"],
  testing: ["Test de génération en cours…", "جارٍ اختبار توليد النص…"],
  tested: ["Réponse textuelle reçue", "تم تلقّي ردّ نصي"],
  testHelp: ["Le test envoie une consigne fictive courte au fournisseur enregistré. Il utilise son quota éventuel.", "يرسل الاختبار تعليمة قصيرة افتراضية إلى المزوّد المسجّل وقد يستخدم حصّته."],
  saveFirst: ["Enregistrez la configuration avant de tester ce fournisseur.", "احفظ الإعداد قبل اختبار هذا المزوّد."],
  transmittedFacts: ["Données transmises pour cette proposition", "المعطيات المرسلة لهذا الاقتراح"],
  rejectedText: ["Proposition bloquée à corriger", "اقتراح موقوف للتصحيح"],
  checkCorrection: ["Vérifier la correction", "التحقّق من التصحيح"],
  puterModel: ["Modèle gratuit Puter", "نموذج Puter المجاني"],
  puterDescription: ["La rédaction utilise une variante gratuite, selon sa disponibilité et le quota du compte Puter.", "تستخدم الصياغة نسخة مجانية حسب توفّرها وحصّة حساب Puter."],
  groqDescription: ["La sélection automatique privilégie un modèle conversationnel du catalogue accessible avec votre clé.", "يفضّل الاختيار التلقائي نموذجاً حوارياً متاحاً لمفتاحك."],
  geminiDescription: ["La sélection privilégie les modèles Flash-Lite compatibles avec la rédaction structurée.", "يفضّل الاختيار نماذج Flash-Lite المتوافقة مع الصياغة المهيكلة."],
} as const;

export function aiText(language: Language, key: keyof typeof copy) {
  return copy[key][language === "ar" ? 1 : 0];
}

export function aiErrorText(language: Language, error: unknown, provider?: AIProviderId) {
  const issue = normalizeAIError(error, provider);
  const summary = issue.code === "validation" && language === "fr" && issue.message !== issue.code ? issue.message
    : errors[issue.code][language === "ar" ? 1 : 0];
  return issue.diagnostic ? summary + " (" + issue.diagnostic + ")" : summary;
}
