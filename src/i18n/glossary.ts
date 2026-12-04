export const businessGlossary = {
  businessPlan: ["Plan d’affaires","مخطط الأعمال"],
  promoter: ["Promoteur","الباعث"],
  investment: ["Investissement","الاستثمار"],
  projectCost: ["Coût du projet","كلفة المشروع"],
  financingPlan: ["Plan de financement","مخطط التمويل"],
  personalContribution: ["Apport personnel","المساهمة الشخصية"],
  workingCapital: ["Fonds de roulement","رأس المال المتداول"],
  workingCapitalRequirement: ["Besoin en fonds de roulement","الاحتياج إلى رأس المال المتداول"],
  requestedLoan: ["Crédit sollicité","القرض المطلوب"],
  turnover: ["Chiffre d’affaires","رقم المعاملات"],
  payrollExpenses: ["Charges de personnel","أعباء الأعوان"],
  socialContributions: ["Cotisations sociales","المساهمات الاجتماعية"],
  depreciation: ["Amortissements","الاستهلاكات"],
  netResult: ["Résultat net","النتيجة الصافية"],
  cash: ["Trésorerie","الخزينة"],
  profitability: ["Rentabilité","المردودية"],
  breakEven: ["Seuil de rentabilité","عتبة المردودية"],
  netPresentValue: ["Valeur actuelle nette","القيمة الحالية الصافية"],
  internalRateOfReturn: ["Taux de rentabilité interne","معدل المردودية الداخلي"],
  cashFlowCapacity: ["Capacité d’autofinancement","القدرة على التمويل الذاتي"],
  repaymentCapacity: ["Capacité de remboursement","القدرة على السداد"],
  debtServiceCoverage: ["Couverture du service de la dette","تغطية خدمة الدين"],
  vat: ["TVA","الأداء على القيمة المضافة"],
  taxExclusive: ["Prix HTVA","السعر دون اعتبار الأداء على القيمة المضافة"],
  taxInclusive: ["Prix TTC","السعر باعتبار جميع الأداءات"],
  bankingAnalysis: ["Analyse bancaire","التحليل البنكي"],
  generalConclusion: ["Conclusion générale","الخاتمة العامة"],
  advisorOpinion: ["Avis du conseiller","رأي المستشار"],
} as const;

export function glossaryArabic(terms: Array<keyof typeof businessGlossary>) {
  return terms.map(term => businessGlossary[term][1]).join("، ");
}
