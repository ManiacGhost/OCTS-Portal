import React from 'react';
import { Link2 } from 'lucide-react';
import { TaxonomyCodeGenerator } from '../components/common/TaxonomyCodeGenerator';

export const UtmGeneratorPage: React.FC = () => (
  <div className="space-y-5">
    <div>
      <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
        <Link2 />
        UTM Generator
      </h1>
      <p>Step 4 of the flow: pick a tactic to build its UTM parameters and tracking URL.</p>
    </div>
    <TaxonomyCodeGenerator />
  </div>
);
