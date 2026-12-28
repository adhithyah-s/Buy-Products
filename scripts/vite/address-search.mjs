import addressSearch from '../../server/address-search.mjs';

function attach(server){
 server.middlewares.use('/api/address-search',(req,res)=>addressSearch(req,res));
}

export function addressSearchPlugin(){
 return {name:'address-search',configureServer:attach,configurePreviewServer:attach};
}
