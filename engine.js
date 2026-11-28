function predict(x,models,eff){
 const f={...x,c_rate:x.discharge_current_a/(x.rated_capacity_ah+1e-9),thermal_stress:Math.abs(x.temperature_c-25),resistance_voltage_drop_v:x.discharge_current_a*x.internal_resistance_ohm,voltage_sag_v:Math.max(0,x.avg_voltage_v-x.min_voltage_v)};
 function average(trees,cols){const v=cols.map(k=>Math.fround(f[k]));let sum=0;
 for(const [left,right,feature,threshold,value] of trees){let i=0;while(left[i]>=0)i=v[feature[i]]<=threshold[i]?left[i]:right[i];sum+=value[i]}return sum/trees.length}
 const cap=average(models[0],data[3]);f.predicted_soh_percent=100*cap/x.rated_capacity_ah;
 return [cap,f.predicted_soh_percent,60*x.avg_voltage_v*cap*eff/x.load_power_w,average(models[1],data[4])];
}
