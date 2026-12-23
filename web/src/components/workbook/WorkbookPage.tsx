"use client";

// The full version of "Value a business yourself": ten years, real companies to compare with, and every setting.

import "@/components/look/look.css";
import "@/components/value/value.css";
import "./workbook.css";
import { ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { SceneView } from "@/components/scene/SceneView";
import { Lines } from "@/components/value/Lines";
import { saveText } from "@/components/value/sums";
import { useOwner } from "@/components/value/useOwner";
import { VALUE } from "@/copy/value";
import { COMPANY_QUESTIONS, WORKBOOK as W, type CompanyQuestionId } from "@/copy/workbook";
import { VALUE_HREF, WORKBOOK_HREF } from "@/lib/links";
import { evaluateFcffModel } from "@/lib/finance/fcffValuator";
import { STARTING_COMPANIES } from "@/lib/finance/startingCompanies";
import { Compared } from "./Compared";
import { InSpreadsheet, TenYears } from "./Folded";
import { rangeOf, rangePicture, splitPicture, tenYearsPicture, type Worked } from "./pictures";
import { asSpreadsheet, fileNameFor } from "./saved";
import { atAverage, GROUPS, workedOut } from "./settings";
import { TwoAtOnce } from "./TwoAtOnce";
import { useCompany } from "./useCompany";
import { share, writingFor } from "./writing";

type Own = NonNullable<ReturnType<typeof useCompany>>;

function Top({ own }: { own: Own | null }) {
  const id = useId();
  return (
    <div className="workbook-top">
      <p className="pl-eyebrow">{W.level}</p>
      <h1 className="pl-title">{W.title}</h1>
      <p className="pl-text">{W.intro}</p>
      <p><Link href={VALUE_HREF}>{W.short}</Link></p>
      {own ? (
        <div className="workbook-start">
          <label htmlFor={id}>{W.start}</label>
          <span className="ask-list">
            <select id={id} value={own.start} onChange={(e) => own.startFrom(e.currentTarget.value)}>{STARTING_COMPANIES.map((c) => <option key={c.id} value={c.id}>{W.starts[c.id]}</option>)}</select>
            <ChevronDown size={18} aria-hidden="true" />
          </span>
          {own.putBack ? <button type="button" onClick={own.putBack}>{W.putBack}</button> : null}
        </div>
      ) : null}
    </div>
  );
}

function Settings({ own, said, worked }: { own: Own; said: string | null; worked: Worked }) {
  const [open, setOpen] = useState<CompanyQuestionId | null>(null);
  const { company, change } = own;
  const parts = workedOut(company);
  return GROUPS.map(({ id, settings }) => (
    <details key={id} open={id === "future"}>
      <summary><h3>{W.groups[id].title}</h3><Plus size={18} aria-hidden="true" /></summary>
      <p>{W.groups[id].text}{id === "returns" && company.waccMode === "guided" ? ` ${W.builtFrom(share(parts.costOfEquity), share(parts.afterTaxCostOfDebt), share(parts.debtWeight))}` : null}</p>
      <Lines questions={settings} words={COMPANY_QUESTIONS} b={company} change={change} writing={worked.writing} said={said} open={open} onOpen={setOpen} />
      {id === "future" ? <button type="button" className="pl-chip" onClick={() => change(atAverage)}>{W.average}</button> : null}
    </details>
  ));
}

function Everything({ own }: { own: Own }) {
  const { company } = own;
  const worked = useMemo<Worked>(() => ({ company, output: evaluateFcffModel(company), writing: writingFor(company.currencySymbol) }), [company]);
  const range = useMemo(() => rangeOf(worked), [worked]);
  const main = useMemo(() => range && rangePicture(worked, range), [worked, range]);
  const [split, ten] = useMemo(() => [splitPicture(worked), tenYearsPicture(worked)], [worked]);
  return (
    <>
      <div className="workbook-now">
        <div className="value-picture">
          <h2 className="sr-only">{W.range}</h2>
          {main ? <SceneView scene={main} /> : <p className="value-empty" role="alert">{W.noAnswer}</p>}
        </div>
        <div className="value-words">
          {range ? <p className="pl-text">{W.why}{company.currentStockPrice > 0 ? ` ${W.priceApart}` : null}</p> : null}
          <div className="numbers"><h2>{W.numbers}</h2><Settings own={own} said={main?.say[0].text ?? null} worked={worked} /></div>
        </div>
      </div>
      <div className="workbook-more">
        {range ? <section className="workbook-behind"><h2>{W.behind}</h2><div><SceneView scene={split} /><SceneView scene={ten} /></div></section> : null}
        <Compared {...worked} />
        {range ? <TwoAtOnce {...worked} /> : null}
        <div className="workbook-folds"><TenYears output={worked.output} /><InSpreadsheet /></div>
        <div className="workbook-end">
          <p><button type="button" className="pl-go" onClick={() => saveText(asSpreadsheet(worked), fileNameFor(company.companyName))}>{W.save}</button><span>{W.saveText}</span></p>
          <p>{VALUE.practice} {VALUE.keptHere}</p>
        </div>
      </div>
    </>
  );
}

export function WorkbookPage() {
  const own = useCompany(useOwner());
  return (
    <div className="pl value workbook">
      <LearnerHeader returnTo={WORKBOOK_HREF} />
      <main id="main-content" tabIndex={-1} className="value-main">
        <Top own={own} />
        {own ? <Everything own={own} /> : <div className="value-picture" aria-busy="true"><div className="value-empty" /></div>}
      </main>
    </div>
  );
}
